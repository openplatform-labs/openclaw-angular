import {
  assertInInjectionContext,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  untracked,
} from "@angular/core";
import { readMissingScopeError } from "@openclaw/gateway-client/browser";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { CronScratchGetResult, CronScratchSetResult } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { redactToolDetail } from "@ui/lib/browser-redact.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";

registerEnglishCatalog(registerCronEnglish);

type Operation = "load" | "reload" | "save" | "remove";
type Notice = "tooLarge" | "conflict" | "saved" | "removed";
type Owner = { jobId: string; gateway: ApplicationGateway; epoch: number };
type Snapshot = Pick<CronScratchGetResult, "currentRevision" | "maxBytes"> & { exists: boolean };
type State = {
  readonly snapshot: Snapshot | null;
  readonly draft: string;
  readonly notice: Notice | null;
  readonly conflict: boolean;
  readonly redacted: boolean;
  readonly pending: Operation | null;
  readonly failure: { operation: Operation; error: unknown } | null;
};

const INITIAL: State = {
  snapshot: null,
  draft: "",
  notice: null,
  conflict: false,
  redacted: false,
  pending: null,
  failure: null,
};
const FAILURE_COPY = {
  load: "loadFailed",
  reload: "reloadFailed",
  save: "saveUnconfirmed",
  remove: "removeUnconfirmed",
} as const satisfies Record<Operation, string>;

const byteLength = (text: string) => new TextEncoder().encode(text).length;

export type CronScratchFailure = {
  readonly message: string;
  /** The technical reason, when `message` is guidance. */
  readonly details: string | null;
};

/**
 * Notes an automation keeps between runs. Loaded on demand, administrators only. Everything is
 * dropped when the automation, gateway, connection or access changes. Call it in an injection
 * context.
 */
export function createCronScratchEditor(options: {
  jobId: () => string;
  /** Defaults to the application gateway. */
  gateway?: () => ApplicationGateway | null;
}) {
  assertInInjectionContext(createCronScratchEditor);
  const page = createGatewayPage({
    gateway: options.gateway,
    onSnapshot: ({ snapshot }) => {
      // Access that comes back must not bring back what was read before.
      if (!readGatewayOperatorAccess(snapshot).canAdmin) {
        page.invalidate();
      }
    },
  });
  const source = computed(() => (options.gateway ? options.gateway() : page.gateway()));
  const owner = computed<Owner | null>(
    () => {
      const gateway = page.gateway();
      const snapshot = page.snapshot();
      return gateway &&
        gateway === source() &&
        snapshot &&
        readGatewayOperatorAccess(snapshot).canAdmin
        ? { gateway, jobId: options.jobId(), epoch: page.epoch() }
        : null;
    },
    {
      equal: (a, b) => a?.gateway === b?.gateway && a?.jobId === b?.jobId && a?.epoch === b?.epoch,
    },
  );
  const state = linkedSignal<Owner | null, State>({ source: owner, computation: () => INITIAL });
  const patch = (next: Partial<State>) => state.update((current) => ({ ...current, ...next }));

  let destroyed = false;
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
  });
  const isCurrent = (expected: Owner) =>
    !destroyed &&
    untracked(owner) === expected &&
    expected.gateway.snapshot.phase === "connected" &&
    readGatewayOperatorAccess(expected.gateway.snapshot).canAdmin;

  const idle = computed(() => state().pending === null && page.connected());
  const editable = computed(() => idle() && !state().conflict);
  const sizeBytes = computed(() => byteLength(state().draft));
  const canSave = computed(() => {
    const { snapshot, redacted } = state();
    return editable() && snapshot !== null && !redacted && sizeBytes() <= snapshot.maxBytes;
  });
  const canRemove = computed(() => editable() && state().snapshot?.exists === true);

  async function run(
    operation: Operation,
    send: (scope: Owner, current: State) => Promise<CronScratchGetResult | CronScratchSetResult>,
  ): Promise<void> {
    const scope = untracked(owner);
    const current = untracked(state);
    if (!scope?.jobId || current.pending || !isCurrent(scope)) {
      return;
    }
    patch({ pending: operation, notice: null, failure: null });
    try {
      const result = await send(scope, current);
      if (!isCurrent(scope)) {
        return;
      }
      if ("reason" in result) {
        patch({ pending: null, conflict: true, notice: "conflict" });
        return;
      }
      const raw = result.scratch?.content ?? "";
      const draft = redactToolDetail(raw);
      patch({
        pending: null,
        snapshot: {
          exists: Boolean(result.scratch),
          currentRevision: result.currentRevision,
          maxBytes: result.maxBytes,
        },
        draft,
        redacted: draft !== raw,
        conflict: false,
        notice: operation === "save" ? "saved" : operation === "remove" ? "removed" : null,
      });
    } catch (error) {
      if (isCurrent(scope)) {
        patch({ pending: null, failure: { operation, error } });
      }
    }
  }

  function request<T>(scope: Owner, method: string, params: Record<string, unknown> = {}) {
    const client = scope.gateway.snapshot.client;
    return client
      ? client.request<T>(method, { id: scope.jobId, ...params })
      : Promise.reject(new Error(`Gateway is not connected: ${method}`));
  }

  const write = (operation: "save" | "remove", content: string | null) =>
    run(operation, (scope, { snapshot }) =>
      request<CronScratchSetResult>(scope, "cron.scratch.set", {
        content,
        expectedRevision: snapshot?.currentRevision,
      }),
    );

  return {
    /** False when the editor should not be shown at all. */
    available: computed(() => owner() !== null),
    /** Null until loaded. `exists` tells saved empty notes from none. */
    snapshot: computed(() => state().snapshot),
    draft: computed(() => state().draft),
    sizeBytes,
    /** Something in the notes looked like a secret, so they can only be removed. */
    redacted: computed(() => state().redacted),
    /** Someone else saved first. The draft stays until it is reloaded. */
    conflict: computed(() => state().conflict),
    pending: computed(() => state().pending),
    canLoad: computed(() => owner() !== null && idle()),
    canEdit: computed(() => editable() && state().snapshot !== null && !state().redacted),
    canSave,
    canRemove,
    message: computed(() => {
      const { notice } = state();
      return notice ? t(`cron.scratch.${notice}`) : "";
    }),
    failure: computed<CronScratchFailure | null>(() => {
      const { failure } = state();
      if (!failure) {
        return null;
      }
      const { error, operation } = failure;
      const diagnostic = formatUiError(error);
      return error instanceof GatewayRequestError &&
        error.gatewayCode === "UNAVAILABLE" &&
        !readMissingScopeError(error)
        ? { message: t(`cron.scratch.${FAILURE_COPY[operation]}`), details: diagnostic }
        : { message: diagnostic, details: null };
    }),
    setDraft(this: void, draft: string): void {
      const { snapshot, redacted } = untracked(state);
      if (untracked(editable) && snapshot && !redacted) {
        patch({ draft });
      }
    },
    /** Reads the notes, replacing the draft. */
    load(this: void): Promise<void> {
      return run(untracked(state).snapshot ? "reload" : "load", (scope) =>
        request<CronScratchGetResult>(scope, "cron.scratch.get"),
      );
    },
    async save(this: void): Promise<void> {
      const { snapshot, draft, redacted, conflict, pending } = untracked(state);
      if (!snapshot || redacted || conflict || pending) {
        return;
      }
      if (byteLength(draft) > snapshot.maxBytes) {
        patch({ notice: "tooLarge" });
        return;
      }
      await write("save", draft);
    },
    async remove(this: void): Promise<void> {
      if (untracked(canRemove)) {
        await write("remove", null);
      }
    },
  };
}
