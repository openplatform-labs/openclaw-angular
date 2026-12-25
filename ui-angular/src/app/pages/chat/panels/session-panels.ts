import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import type { ChatProcessShowRequest } from "@ui/pages/chat/components/chat-details-types.ts";
import { ProcessesPanelData } from "@ui/pages/chat/processes-panel-data.ts";
import { SubagentsPanelData } from "@ui/pages/chat/subagents-panel-data.ts";

export type SessionPanelInput = {
  readonly sessionKey: string;
  readonly agentId: string;
  readonly presented: boolean;
};

type SessionPanelSource<Input> = {
  sync(input: Input): void;
  dispose(): void;
};

/**
 * Keeps one panel of ui/src in step with its session. It reads only while it is shown. `select`
 * runs after each change of an input, and `sessionChanged` is true for the first one.
 */
function followSession<Input extends SessionPanelInput, Data extends SessionPanelSource<Input>>(
  input: () => Input,
  create: (changed: () => void) => Data,
  select: (data: Data, sessionChanged: boolean) => void,
): Signal<Data> {
  const changes = signal(0);
  const data = create(() => changes.update((value) => value + 1));
  let session = "";
  effect(() => {
    const current = input();
    untracked(() => {
      const next = JSON.stringify([current.sessionKey, current.agentId]);
      const sessionChanged = next !== session;
      session = next;
      data.sync(current);
      select(data, sessionChanged);
    });
  });
  inject(DestroyRef).onDestroy(() => data.dispose());
  // The object changes in place, so each publication counts.
  return computed(
    () => {
      changes();
      return data;
    },
    { equal: () => false },
  );
}

/** Calls `apply` with what each new request asks for. A request can be taken only once. */
function takeRequests<T>(
  request: () => (() => T | undefined) | undefined,
): (apply: (target: T) => void) => void {
  let applied: (() => T | undefined) | undefined;
  return (apply) => {
    const next = request();
    if (next === applied) {
      return;
    }
    applied = next;
    const target = next?.();
    if (target !== undefined) {
      apply(target);
    }
  };
}

export type ProcessSelection = {
  /** The process whose output is open. Null shows the list. */
  readonly instanceId: string | null;
  /** It was opened from the session details, so "back" goes there. */
  readonly fromDetails: boolean;
};

const PROCESS_LIST: ProcessSelection = { instanceId: null, fromDetails: false };

/**
 * The processes of a session, for the processes panel. `data()` has the rows, the errors and
 * `refresh`, `stop`. Needs an injection context.
 */
export function createProcessesPanel(
  context: ApplicationContext,
  input: () => SessionPanelInput & {
    readonly showRequest?: () => ChatProcessShowRequest | undefined;
  },
) {
  const selection = signal<ProcessSelection>(PROCESS_LIST);
  const take = takeRequests(() => untracked(input).showRequest);
  const data = followSession(
    input,
    (changed) => new ProcessesPanelData(context, changed),
    (_data, sessionChanged) => {
      if (sessionChanged) {
        selection.set(PROCESS_LIST);
      }
      take(({ instanceId, fromDetails }) => selection.set({ instanceId, fromDetails }));
    },
  );
  effect(() => {
    const { error, rows } = data().snapshot;
    if (error && !rows.length) {
      selection.set(PROCESS_LIST);
    }
  });
  return {
    data,
    selection: selection.asReadonly(),
    open: (instanceId: string) => selection.set({ instanceId, fromDetails: false }),
    showList: () => selection.set(PROCESS_LIST),
  };
}

/**
 * The subagents of a session, for the subagents panel. `data().selection` has the subagent that is
 * open and its conversation. Needs an injection context.
 */
export function createSubagentsPanel(
  context: ApplicationContext,
  input: () => SessionPanelInput & {
    readonly mobile: boolean;
    /** Null shows the list. */
    readonly showRequest?: () => string | null | undefined;
  },
) {
  const take = takeRequests(() => untracked(input).showRequest);
  const agentOf = (data: SubagentsPanelData, key: string) =>
    data.rows.find((row) => row.session.key === key)?.session.agentId ??
    parseAgentSessionKey(key)?.agentId ??
    untracked(input).agentId;
  const select = (data: SubagentsPanelData, key: string | null) =>
    data.selection.select(key, key ? agentOf(data, key) : undefined);
  const data = followSession(
    () => {
      const current = input();
      return { ...current, includeDescendants: !current.mobile };
    },
    (changed) => new SubagentsPanelData(context, changed),
    (source, sessionChanged) => {
      if (sessionChanged) {
        select(source, null);
      }
      take((key) => select(source, key));
    },
  );
  return {
    data,
    /** Null goes back to the list. */
    select: (key: string | null) => untracked(() => select(data(), key)),
  };
}
