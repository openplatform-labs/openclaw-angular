import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  type Signal,
  untracked,
} from "@angular/core";
import type { SessionDiffFile, SessionsDiffResult } from "@openclaw/gateway-protocol";
import { parseSessionDiffPatch } from "@ui/lib/chat/session-diff.ts";
import type { DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import {
  isSameDiffScope,
  type SessionDiffEntry,
  type SessionDiffInputs,
  type SessionDiffScope,
  type SessionDiffSource,
  type SessionDiffValue,
} from "./session-diff-model";

const COMPUTING_POLL_MS = 500;

type Target = {
  readonly loader: ReturnType<SessionDiffInputs["loader"]>;
  readonly owner: ReturnType<SessionDiffInputs["owner"]>;
  readonly scope: SessionDiffScope;
};
type Reload = { readonly target: Target; readonly result?: SessionsDiffResult };
/** `deferred` once the panel could not read because nobody sees it. */
type Request = { readonly target: Target; readonly reload: Reload | null; deferred: boolean };

export const formatDiffGap = (count: number): string =>
  t("chat.sessionDiff.unmodifiedLines", { count: String(count) });

function createSource(file: SessionDiffFile): SessionDiffSource {
  const parsed = file.patch ? parseSessionDiffPatch(file.patch, formatDiffGap) : null;
  return {
    parsed,
    lines: signal<readonly DiffLine[]>(parsed?.lines ?? []),
    expandedGaps: signal<ReadonlyMap<DiffLine, ReadonlySet<DiffLine>>>(new Map()),
    hasFileText: signal(true),
  };
}

const hasSameChanges = (left: SessionDiffFile, right: SessionDiffFile): boolean =>
  left.path === right.path &&
  left.oldPath === right.oldPath &&
  left.patch === right.patch &&
  left.binary === right.binary &&
  left.truncated === right.truncated;

/**
 * Reads the changes of a session. A read belongs to its loader, owner and scope: with other ones its
 * answer is dropped. It waits while the panel is not on screen, and asks again while the gateway
 * still computes. A repeated read keeps what is shown until the answer is there.
 */
export function createSessionDiffRead(
  inputs: SessionDiffInputs,
  scope: Signal<SessionDiffScope>,
  onValue: (value: SessionDiffValue, known: readonly SessionDiffEntry[]) => void,
) {
  const value = signal<SessionDiffValue | null>(null);
  const isComputing = signal(false);
  const target = computed(
    (): Target => ({ loader: inputs.loader(), owner: inputs.owner(), scope: scope() }),
    { equal: sameScope },
  );
  const reload = signal<Reload | null>(null);
  const request = computed((): Request => ({
    target: target(),
    reload: reload(),
    deferred: false,
  }));
  const settled = signal<{
    readonly request: Request;
    readonly error: { readonly error: unknown } | null;
  } | null>(null);
  let destroyed = false;
  inject(DestroyRef).onDestroy(() => (destroyed = true));

  const isCurrentRequest = (current: Request) => !destroyed && untracked(request) === current;

  async function load(current: Request, isActive: () => boolean, refresh: boolean): Promise<void> {
    const isCurrent = () => isActive() && isCurrentRequest(current);
    if (!isCurrent()) {
      return;
    }
    const { loader, owner, scope: requestedScope } = current.target;
    if (!loader) {
      isComputing.set(false);
      value.set(null);
      settled.set({ request: current, error: null });
      return;
    }
    if (inputs.active() === false || document.visibilityState === "hidden") {
      isComputing.set(true);
      current.deferred = true;
      settled.set({ request: current, error: null });
      return;
    }
    if (current.deferred) {
      reload.set({ target: current.target });
      return;
    }
    isComputing.set(false);
    try {
      const known = current.reload?.target === current.target ? current.reload.result : undefined;
      const result =
        known ??
        (await (refresh ? loader(requestedScope, { refresh: true }) : loader(requestedScope)));
      if (!isCurrent()) {
        return;
      }
      if (result.computing) {
        isComputing.set(true);
        return;
      }
      const previous = value();
      const reusable =
        previous?.owner === owner && isSameDiffScope(previous.scope, requestedScope)
          ? previous.views
          : [];
      const views = result.files.map((file): SessionDiffEntry => ({
        file,
        source:
          reusable.find((view) => hasSameChanges(view.file, file))?.source ?? createSource(file),
      }));
      const next = { owner, scope: requestedScope, result, views };
      value.set(next);
      inputs.onResult()?.({ owner, scope: requestedScope, result });
      onValue(next, reusable);
      settled.set({ request: current, error: null });
    } catch (error) {
      if (isCurrent()) {
        settled.set({ request: current, error: { error } });
      }
    }
  }

  effect((onCleanup) => {
    const current = request();
    let active = true;
    onCleanup(() => (active = false));
    untracked(() => void load(current, () => active, current.reload?.target === current.target));
  });
  createVisiblePoll(COMPUTING_POLL_MS, () => void load(untracked(request), () => true, false), {
    enabled: () => isComputing() && inputs.active() !== false,
  });

  /** Undefined while the read runs, null after an answer. */
  const outcome = computed(() => {
    const last = settled();
    return last?.request === request() ? last.error : undefined;
  });
  /** What is shown belongs to another session or scope. */
  const isAwaitingDestination = computed(() => {
    const current = value();
    return (
      Boolean(inputs.loader()) &&
      (current === null || current.owner !== inputs.owner() || current.scope !== scope())
    );
  });

  return {
    value: value.asReadonly(),
    /** The read that a changed scope or a reload replaces. For the answer of a slow action. */
    request: request as Signal<object>,
    isAwaitingDestination,
    isLoading: computed(
      () =>
        Boolean(inputs.loader()) &&
        (outcome() === undefined || (outcome() === null && isAwaitingDestination())),
    ),
    failure: computed(() => outcome() ?? null),
    /** Reads again. With a result, takes that one instead of asking. */
    reload: (result?: SessionsDiffResult) => reload.set({ target: untracked(target), result }),
  };
}

export type SessionDiffRead = ReturnType<typeof createSessionDiffRead>;
