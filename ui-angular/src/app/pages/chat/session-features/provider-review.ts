import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { registerChatProviderReviewEnglish } from "@ui/i18n/locales/en-chat-provider-review.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveUiSelectedSessionAgentId } from "@ui/lib/sessions/session-key.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { dispatchChatSlashCommand } from "@ui/pages/chat/chat-commands.ts";
import {
  chatProviderReviewRow,
  holdProviderReviewQueuedInputs,
  type ChatProviderReview,
} from "@ui/pages/chat/chat-provider-review.ts";
import {
  isTerminalFailureChatSendAck,
  normalizeChatSendAck,
} from "@ui/pages/chat/chat-send-ack.ts";
import type { ChatHost } from "@ui/pages/chat/chat-send-contract.ts";

registerEnglishCatalog(registerChatProviderReviewEnglish);

type ReviewPresentation = {
  readonly open: boolean;
  /** The gateway accepted the continuation; the reply is not there yet. */
  readonly submitted: boolean;
  readonly error: string | null;
  readonly failedAttemptId: string | null;
  readonly activity: "continuing" | "checking" | null;
};

/** One review on one connection. A new review, session or connection starts from the beginning. */
type ReviewBinding = {
  readonly sessionKey: string;
  readonly sessionId: string;
  readonly agentId: string | undefined;
  readonly client: ChatHost["client"];
  readonly connectionEpoch: number;
  readonly connectionGeneration: number | undefined;
  readonly review: ChatProviderReview;
  readonly presentation: ReturnType<typeof signal<ReviewPresentation>>;
  idempotencyKey: string;
  attemptedRunId: string | null;
  accepted: boolean;
};

export type ProviderReviewView = {
  /** Undefined unless the provider paused or stopped the session. */
  readonly review: ChatProviderReview | undefined;
  readonly title: string;
  readonly body: string;
  /** There are findings to read. */
  readonly hasFindings: boolean;
  /** The user may continue after reading them. */
  readonly canContinue: boolean;
  readonly available: boolean;
  readonly canWrite: boolean;
  /** The findings are open. */
  readonly open: boolean;
  readonly pending: boolean;
  readonly refreshing: boolean;
  readonly submitted: boolean;
  readonly error: string | null;
};

export interface ProviderReview {
  readonly view: Signal<ProviderReviewView>;
  open(): void;
  close(): void;
  /** Continues the session with the message that the provider review proposes. */
  acknowledge(): Promise<void>;
  /** Asks again what became of an accepted continuation. */
  refresh(): Promise<void>;
  /** Starts the conversation over. */
  reset(): Promise<void>;
}

/**
 * The review of a session that its model provider paused, and the user's answer to it. `published`
 * changes with each publication of the sessions list, whose rows are read through `host.sessions`.
 */
export function createProviderReview(
  host: ChatHost,
  options: { readonly canWrite: Signal<boolean>; readonly published: Signal<unknown> },
): ProviderReview {
  const { canWrite, published } = options;
  let alive = true;
  const readRow = () => {
    published();
    return chatProviderReviewRow(host);
  };

  const matches = (binding: ReviewBinding) => {
    const row = readRow();
    const review = row?.providerReview;
    return (
      host.connected &&
      host.client === binding.client &&
      host.connectionEpoch === binding.connectionEpoch &&
      host.client?.connectionGeneration === binding.connectionGeneration &&
      host.sessionKey === binding.sessionKey &&
      resolveUiSelectedSessionAgentId(host) === binding.agentId &&
      row?.sessionId === binding.sessionId &&
      (!host.currentSessionId || host.currentSessionId === binding.sessionId) &&
      review?.id === binding.review.id &&
      review.runId === binding.review.runId &&
      review.explanation === binding.review.explanation &&
      review.continuationMessage === binding.review.continuationMessage &&
      review.canContinue === binding.review.canContinue
    );
  };
  let previous: ReviewBinding | null = null;
  const bindingSignal = computed((): ReviewBinding | null => {
    const row = readRow();
    if (!host.connected || !row?.sessionId || !row.providerReview) {
      return (previous = null);
    }
    if (previous && matches(previous)) {
      return previous;
    }
    return (previous = {
      sessionKey: host.sessionKey,
      sessionId: row.sessionId,
      agentId: resolveUiSelectedSessionAgentId(host),
      client: host.client,
      connectionEpoch: host.connectionEpoch,
      connectionGeneration: host.client?.connectionGeneration,
      review: row.providerReview,
      presentation: signal<ReviewPresentation>({
        open: false,
        submitted: false,
        error: null,
        failedAttemptId: null,
        activity: null,
      }),
      idempotencyKey: generateUUID(),
      attemptedRunId: null,
      accepted: false,
    });
  });
  const current = () => {
    const binding = untracked(bindingSignal);
    return alive && binding && untracked(() => matches(binding)) ? binding : null;
  };
  const isCurrent = (binding: ReviewBinding) => current() === binding;
  const update = (binding: ReviewBinding, patch: Partial<ReviewPresentation>) => {
    if (isCurrent(binding)) {
      binding.presentation.update((value) => ({ ...value, ...patch }));
    }
  };
  const failureMessage = (error?: string) =>
    error
      ? `${t("chat.providerReview.continuationFailedWithReason")} ${formatUiError(error)}`
      : t("chat.providerReview.continuationFailed");
  const recordFailure = (binding: ReviewBinding, error: string) => {
    binding.accepted = false;
    binding.attemptedRunId = null;
    binding.idempotencyKey = generateUUID();
    update(binding, { submitted: false, error, failedAttemptId: null });
  };

  // An accepted continuation can still fail as a run.
  effect(() => {
    const binding = bindingSignal();
    const row = readRow();
    const presentation = binding?.presentation();
    if (
      binding?.attemptedRunId &&
      presentation?.activity === null &&
      presentation.failedAttemptId !== binding.attemptedRunId &&
      row?.lastRunId === binding.attemptedRunId &&
      row.hasActiveRun === false &&
      !row.activeRunIds?.length &&
      (row.status === "failed" || row.status === "timeout" || row.status === "killed")
    ) {
      const { attemptedRunId } = binding;
      const error = untracked(() => failureMessage(row.lastRunError));
      binding.presentation.update((value) => ({
        ...value,
        submitted: false,
        error,
        failedAttemptId: attemptedRunId,
      }));
    }
  });
  inject(DestroyRef).onDestroy(() => (alive = false));

  const checkStatus = async (binding: ReviewBinding): Promise<void> => {
    if (!isCurrent(binding) || !binding.accepted) {
      return;
    }
    update(binding, { activity: "checking", error: null });
    let error: string | null = null;
    try {
      const outcome = await host.sessions.reconcileMutation(binding.agentId);
      error = outcome.status === "failed" ? t("chat.providerReview.refreshFailed") : null;
    } catch (cause) {
      error = formatUiError(cause);
    }
    update(binding, { activity: null, error });
  };

  return {
    view: computed(() => {
      const review = readRow()?.providerReview;
      const binding = bindingSignal();
      const presentation = binding?.presentation();
      const activity = presentation?.activity ?? null;
      const hasFindings = Boolean(review?.explanation?.trim());
      return {
        review,
        title: t(
          review?.canContinue
            ? "chat.providerReview.pausedTitle"
            : "chat.providerReview.stoppedTitle",
        ),
        body: t(
          !hasFindings
            ? "chat.providerReview.stoppedBody"
            : review?.canContinue
              ? "chat.providerReview.pausedBody"
              : "chat.providerReview.stoppedWithFindingsBody",
        ),
        hasFindings,
        canContinue: Boolean(
          review?.canContinue && hasFindings && review.continuationMessage?.trim(),
        ),
        available: Boolean(binding),
        canWrite: canWrite(),
        open: presentation?.open ?? false,
        pending: activity === "continuing",
        refreshing: activity === "checking",
        submitted:
          activity === "checking" || (activity === null && (presentation?.submitted ?? false)),
        error: activity === null ? (presentation?.error ?? null) : null,
      };
    }),
    open: () => {
      const binding = current();
      if (binding) {
        update(binding, { open: true });
      }
    },
    close: () => {
      const binding = current();
      if (binding) {
        update(binding, { open: false });
      }
    },
    reset: async () => {
      const binding = current();
      if (binding && untracked(binding.presentation).activity !== "continuing") {
        update(binding, { open: false });
        await dispatchChatSlashCommand(host, "clear", "");
      }
    },
    refresh: async () => {
      const binding = current();
      if (binding && untracked(binding.presentation).activity === null) {
        await checkStatus(binding);
      }
    },
    acknowledge: async () => {
      const binding = current();
      const presentation = binding && untracked(binding.presentation);
      if (
        !binding ||
        !presentation?.open ||
        presentation.activity === "continuing" ||
        !untracked(canWrite) ||
        !binding.review.canContinue ||
        !binding.review.explanation?.trim() ||
        !binding.review.continuationMessage?.trim()
      ) {
        return;
      }
      const failed =
        binding.attemptedRunId !== null && presentation.failedAttemptId === binding.attemptedRunId;
      if (binding.accepted && !failed) {
        return;
      }
      if (failed) {
        recordFailure(binding, presentation.error ?? failureMessage());
      }
      // Waiting messages were written before the findings, so they must not follow by themselves.
      if (!holdProviderReviewQueuedInputs(host, binding.sessionKey, binding.agentId)) {
        update(binding, { error: t("chat.providerReview.queueHoldFailed") });
        return;
      }
      const { client, idempotencyKey } = binding;
      if (!client) {
        return;
      }
      binding.attemptedRunId = idempotencyKey;
      update(binding, { activity: "continuing", error: null });
      try {
        const result = await client.request("sessions.providerReview.continue", {
          sessionKey: binding.sessionKey,
          ...(binding.agentId ? { agentId: binding.agentId } : {}),
          sessionId: binding.sessionId,
          reviewId: binding.review.id,
          idempotencyKey,
        });
        if (!isCurrent(binding)) {
          return;
        }
        const ack = normalizeChatSendAck(result, idempotencyKey);
        if (isTerminalFailureChatSendAck(ack)) {
          recordFailure(binding, failureMessage());
          return;
        }
        binding.attemptedRunId = ack.runId;
        binding.accepted = true;
        update(binding, { submitted: true });
        await checkStatus(binding);
      } catch (error) {
        // The request may have arrived: a retry with the same key cannot start a second run.
        update(binding, { error: formatUiError(error) });
      } finally {
        if (untracked(binding.presentation).activity === "continuing") {
          update(binding, { activity: null });
        }
      }
    },
  };
}
