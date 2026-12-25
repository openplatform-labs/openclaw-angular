import {
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { SESSION_VISIBILITY_VALUES } from "@openclaw/gateway-protocol/schema/sessions-sharing-constants";
import { formatUiError } from "@ui/lib/format-error.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { projectChatSessionToolGrants } from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";
import {
  canManageChatSessionSharing,
  type ChatSessionSharingAction,
  type ChatSessionSharingOutcome,
  type ChatSessionSharingProps,
} from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { projectChatSessionSharingRoster } from "./sharing-roster";

/** The session that a change belongs to. */
type SharingScope = {
  readonly key: string | undefined;
  readonly sessionId: string | undefined;
  readonly signal: AbortSignal | undefined;
};

export interface ChatSessionSharingPresentation {
  /** Another object for every other session. What a person typed or opened ends with it. */
  readonly scope: Signal<object>;
  /** A change is on its way. */
  readonly busy: Signal<boolean>;
  /** The last change threw. Gone with the next one. */
  readonly failure: Signal<string | undefined>;
  /** What to say about the last read or change. */
  readonly error: Signal<string | undefined>;
  readonly reading: Signal<boolean>;
  /** Nothing about the people of this session is on screen yet. */
  readonly firstRead: Signal<boolean>;
  /**
   * `visibility:<mode>`, `public:enable`, `public:disable`, `public:copy`,
   * `permission:<level>:<person>` or `tool-grant:<person>\0<tool>`. What the user may not do now
   * is refused. Undefined when the session changed meanwhile.
   */
  select(value: string): Promise<void | ChatSessionSharingOutcome>;
}

const UNAVAILABLE: ChatSessionSharingOutcome = { status: "unavailable" };

export const allowedVisibilities = (props: ChatSessionSharingProps) =>
  props.state?.result?.allowedVisibilities ??
  props.allowedVisibilities ?? [props.session?.visibility ?? "shared"];

function selectItem(props: ChatSessionSharingProps, value: string): ChatSessionSharingAction {
  const { session, state } = props;
  if (!session || !canManageChatSessionSharing(session) || state?.loading) {
    return UNAVAILABLE;
  }
  if (value.startsWith("public:")) {
    if (!state?.result) {
      return UNAVAILABLE;
    }
    if (value === "public:copy" && state.result.publicShare) {
      return props.onCopyPublicLink?.();
    }
    if (
      !props.publicShareDisabledReason &&
      (value === "public:enable" || value === "public:disable")
    ) {
      return props.onPublicShareChange?.(value === "public:enable");
    }
    return undefined;
  }
  if (value.startsWith("visibility:")) {
    const visibility = SESSION_VISIBILITY_VALUES.find((option) => value === `visibility:${option}`);
    return visibility &&
      allowedVisibilities(props).includes(visibility) &&
      !props.visibilityDisabledReason &&
      visibility !== (session.visibility ?? "shared")
      ? props.onVisibilityChange(visibility)
      : undefined;
  }
  if (value.startsWith("tool-grant:")) {
    const [identityId, tool, ...rest] = value.slice("tool-grant:".length).split("\0");
    if (!identityId || !tool || rest.length > 0) {
      return UNAVAILABLE;
    }
    const grant = projectChatSessionToolGrants(state?.result)
      .get(identityId)
      ?.find((row) => row.tool === tool);
    return grant?.revocable && !props.toolGrantRevokeDisabledReason
      ? props.onToolGrantRevoke?.(identityId, tool)
      : UNAVAILABLE;
  }
  if (!value.startsWith("permission:")) {
    return undefined;
  }
  const separator = value.indexOf(":", "permission:".length);
  const level = value.slice("permission:".length, separator);
  const identityId = value.slice(separator + 1);
  const row = projectChatSessionSharingRoster(props).find(
    ({ identity }) => identity.id === identityId,
  );
  const access = row?.options.find((option) => option === level);
  if (!row || row.fixed || row.disabledReason || row.level === level || !access) {
    return UNAVAILABLE;
  }
  if (row.invitedAccess) {
    return props.onMemberAccessChange?.(identityId, access);
  }
  if (session.visibility !== "read-only" && session.visibility !== "suggest") {
    return UNAVAILABLE;
  }
  const member = level === "send";
  const reason = member ? props.memberAddDisabledReason : props.memberRemoveDisabledReason;
  return reason ? undefined : props.onMemberChange(identityId, member);
}

/**
 * Runs the changes of a sharing control for the session it shows. Another session, or a session
 * that is replaced under the same key, ends them: a late answer then changes nothing.
 * Port of ui/src/pages/chat/components/chat-session-sharing-presentation.ts. Needs an injection
 * context.
 */
export function createChatSessionSharingPresentation(
  source: () => ChatSessionSharingProps | null | undefined,
): ChatSessionSharingPresentation {
  const scope = computed(
    (): SharingScope => {
      const props = source();
      return {
        key: props?.session?.key,
        sessionId: props?.session?.sessionId,
        signal: props?.operationSignal,
      };
    },
    {
      equal: (a, b) => a.key === b.key && a.sessionId === b.sessionId && a.signal === b.signal,
    },
  );
  const running = linkedSignal({ source: scope, computation: () => 0 });
  const failure = linkedSignal({ source: scope, computation: (): string | undefined => undefined });
  const busy = computed(() => running() > 0);
  let latest = 0;

  const read = computed(() => source()?.state?.read);
  const settled = signal<Promise<void> | undefined>(undefined);
  const reading = computed(() => read() !== undefined && read() !== settled());
  const shown = linkedSignal({ source: scope, computation: () => false });
  effect(() => {
    const pending = read();
    const done = () => settled.set(pending);
    void pending?.then(done, done);
  });
  effect(() => {
    scope();
    if (!reading()) {
      shown.set(true);
    }
  });

  const disposed = Promise.withResolvers<void>();
  inject(DestroyRef).onDestroy(() => disposed.resolve());

  const settle = async (
    target: SharingScope,
    pending: Promise<void | ChatSessionSharingOutcome>,
  ): Promise<void | ChatSessionSharingOutcome> => {
    const retired = Promise.withResolvers<void>();
    const stop =
      target.signal && listen(target.signal, "abort", () => retired.resolve(), { once: true });
    if (target.signal?.aborted) {
      retired.resolve();
    }
    const owned = scope() === target;
    if (owned) {
      running.update((count) => count + 1);
    }
    try {
      return await Promise.race([pending, retired.promise, disposed.promise]);
    } finally {
      stop?.();
      if (owned && scope() === target) {
        running.update((count) => count - 1);
      }
    }
  };

  return {
    scope,
    busy,
    failure: failure.asReadonly(),
    error: computed(() => source()?.state?.error || (busy() ? undefined : failure())),
    reading,
    firstRead: computed(() => reading() && !shown()),
    select: (value) =>
      untracked(async (): Promise<void | ChatSessionSharingOutcome> => {
        const props = source();
        if (!props) {
          return undefined;
        }
        const target = scope();
        const attempt = (latest += 1);
        failure.set(undefined);
        try {
          const selected = selectItem(props, value);
          return selected instanceof Promise ? await settle(target, selected) : selected;
        } catch (cause) {
          if (target.signal?.aborted || untracked(scope) !== target) {
            return undefined;
          }
          const error = formatUiError(cause);
          if (attempt === latest) {
            failure.set(error);
          }
          return { status: "failed", error };
        }
      }),
  };
}
