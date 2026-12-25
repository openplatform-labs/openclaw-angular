import { computed, DestroyRef, inject, linkedSignal, untracked, type Signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import { chatFailureRunId, hasDirectSessionRun } from "@ui/pages/chat/run-lifecycle.ts";
import { createTimeout } from "../../../core/adapters/timers";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

export type PaneRetryTimer = {
  /** The failed run that is tried again at its reset time. */
  readonly runId: string | undefined;
  /**
   * Returns the function that starts the wait, or undefined when this run cannot be retried now.
   * With `automatic` only a run that the user let retry by itself is accepted.
   */
  readonly prepare: (
    runId: string,
    resetAt: number,
    retry: () => void,
    automatic?: boolean,
  ) => (() => void) | undefined;
  readonly cancel: () => void;
};

type Outcome = Pick<GatewaySessionRow, "lastRunId" | "status">;
type Armed = {
  readonly runId: string;
  readonly resetAt: number;
  readonly lifetime: readonly unknown[];
  readonly outcome: Outcome;
  readonly retry: () => void;
};

const MAX_DELAY_MS = 2_147_483_647;

const sameLifetime = (left: readonly unknown[], right: readonly unknown[]) =>
  left.length === right.length && left.every((value, index) => Object.is(value, right[index]));

/** The failure is still the last thing that happened, also when its row arrives late. */
const isExpectedOutcome = (runId: string, seen: Outcome, now: Outcome | undefined) =>
  (now?.status !== "done" ||
    (Boolean(now.lastRunId) &&
      now.lastRunId !== runId &&
      now.lastRunId === seen.lastRunId &&
      seen.status === "done")) &&
  (!now?.lastRunId || now.lastRunId === runId || now.lastRunId === seen.lastRunId);

/**
 * Tries a run again when the usage limit resets. Anything the user does with the session first
 * cancels it. Port of ui/src/pages/chat/components/chat-scheduled-retry.tsx.
 */
export function createPaneRetryTimer(options: {
  context: ApplicationContext;
  state: PaneState;
  facts: PaneSessionFacts;
  addingSuggestion: () => boolean;
}): Signal<PaneRetryTimer> {
  const { gateway } = options.context;
  const { row, gateway: snapshot } = options.facts;
  const { host, composer, active, presented } = options.state;
  const read = () => ({
    session: row(),
    connected: host.connected,
    ownsComposer: active() && presented(),
    draft: composer.draft(),
    modelSwitching: Boolean(host.chatModelSwitchPromises[host.sessionKey]),
    runActive: hasDirectSessionRun(host),
    sending: host.chatSending || options.addingSuggestion(),
    runError: host.chatRunError,
  });
  const lifetime = computed(
    (): readonly unknown[] => {
      const { phase, client } = snapshot();
      const now = read();
      composer.editRevision();
      return [
        gateway.connectionRevision,
        phase,
        client?.connectionGeneration,
        now.connected,
        host.sessionKey,
        host.currentSessionId,
        resolveChatAgentId(host),
        now.draft,
        composer.controller.persistence.draftRevision,
        now.ownsComposer,
        now.modelSwitching,
        now.session?.sessionModelRevision,
        now.session?.modelProvider,
        now.session?.model,
        now.session?.agentRuntime?.id,
        now.session?.abortedLastRun === true,
        now.runError?.kind,
        // The row of the end can follow the error; `runActive` notices new work.
        now.runActive,
        now.sending,
        chatFailureRunId(now.runError, now.session),
      ];
    },
    { equal: sameLifetime },
  );
  const outcome = computed(
    (): Outcome => ({ lastRunId: row()?.lastRunId, status: row()?.status }),
    { equal: (left, right) => left.lastRunId === right.lastRunId && left.status === right.status },
  );
  const armed = linkedSignal<{ lifetime: readonly unknown[]; outcome: Outcome }, Armed | undefined>(
    {
      source: () => ({ lifetime: lifetime(), outcome: outcome() }),
      computation: (now, previous) => {
        const current = previous?.value;
        if (
          !current ||
          !sameLifetime(current.lifetime, now.lifetime) ||
          !isExpectedOutcome(current.runId, current.outcome, now.outcome)
        ) {
          return undefined;
        }
        return current.outcome.lastRunId === now.outcome.lastRunId &&
          current.outcome.status === now.outcome.status
          ? current
          : { ...current, outcome: now.outcome };
      },
    },
  );

  const cancel = () => {
    host.autoRetryRunId = undefined;
    timeout.cancel();
    armed.set(undefined);
  };
  const timeout = createTimeout(
    () => {
      const scheduled = untracked(armed);
      if (!scheduled) {
        return;
      }
      const remaining = scheduled.resetAt - Date.now();
      if (remaining > 0) {
        timeout.schedule(Math.min(remaining, MAX_DELAY_MS));
      } else {
        cancel();
        scheduled.retry();
      }
    },
    () => {
      const scheduled = armed();
      return scheduled && Math.min(MAX_DELAY_MS, Math.max(0, scheduled.resetAt - Date.now()));
    },
  );

  // Tracked by the row that offers the retry, which goes when this run cannot be tried again.
  const prepare: PaneRetryTimer["prepare"] = (runId, resetAt, retry, automatic = false) => {
    const refused = () => automatic && host.autoRetryRunId !== runId;
    const now = read();
    const seen = { lifetime: lifetime(), outcome: outcome() };
    if (
      refused() ||
      !now.ownsComposer ||
      !now.connected ||
      now.runActive ||
      now.sending ||
      now.modelSwitching ||
      chatFailureRunId(now.runError, now.session) !== runId ||
      !isExpectedOutcome(runId, seen.outcome, seen.outcome) ||
      resetAt <= Date.now()
    ) {
      return undefined;
    }
    const skip = automatic && (now.draft || now.session?.abortedLastRun);
    return () => {
      if (refused()) {
        return;
      }
      host.autoRetryRunId = undefined;
      if (!skip && sameLifetime(seen.lifetime, untracked(lifetime))) {
        armed.set({ runId, resetAt, retry, ...seen });
      }
    };
  };

  host.cancelScheduledRetry = cancel;
  inject(DestroyRef).onDestroy(() => {
    host.cancelScheduledRetry = undefined;
    host.autoRetryRunId = undefined;
  });

  const runId = computed(() => armed()?.runId);
  return computed(() => ({ runId: runId(), prepare, cancel }));
}
