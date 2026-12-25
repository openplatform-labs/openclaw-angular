import { computed, effect, linkedSignal, untracked, type Signal } from "@angular/core";
import type { ControlUiSurfaceProps } from "@openclaw-src/plugin-sdk/control-ui.js";
import { readStandaloneClaudeLimitReset } from "@openclaw-src/shared/claude-cli-usage-limit.js";
import {
  describeRunFailureRecovery,
  ERROR_DETAILS_SEPARATOR,
} from "@openclaw-src/shared/provider-run-failure-presentation.js";
import { CLAUDE_FIVE_HOUR_LIMIT_CODE } from "@openclaw-src/shared/provider-run-failure-shape.js";
import {
  HARNESS_UPDATE_REQUIRED_CODE,
  requestedFailureRecoveries,
  type RunFailureNotice,
  type RunFailureRecovery,
} from "@openclaw-src/shared/run-failure-notice.js";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { readChatFailurePresentation } from "@ui/pages/chat/components/chat-failure-presentation.ts";
import {
  isSingleFailure,
  readChatFailureTitle,
  readRetiredChatFailureTitle,
  usesProviderModelRecovery,
} from "@ui/pages/chat/components/chat-failure-text.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import type { ChatRunFailureAction, ChatRunFailureWait } from "./chat-run-failure-notice";
import type { ChatNoticeRecovery } from "./notice-types";

export type RunFailureSource = {
  failure: Signal<RunFailureNotice>;
  repeatCount: () => number | undefined;
  recovery: Signal<ChatNoticeRecovery | undefined>;
  modelCatalog: Signal<ModelCatalogEntry[] | undefined>;
};

export type RunFailureModel = {
  /** Undefined for a failure that is over and has nothing left to say. */
  title: Signal<string | undefined>;
  card: Signal<boolean>;
  description: Signal<string | undefined>;
  details: Signal<string | undefined>;
  actions: Signal<readonly ChatRunFailureAction[]>;
  waiting: Signal<ChatRunFailureWait | undefined>;
  feedback: Signal<ControlUiSurfaceProps["run-failure-feedback"] | undefined>;
  usageDetails: Signal<(() => void) | undefined>;
};

/**
 * What the pane can offer for a failed run: port of RunFailure in
 * ui/src/pages/chat/components/chat-failed-reply.tsx. Call it in an injection context.
 */
export function createRunFailure(source: RunFailureSource): RunFailureModel {
  const { failure, repeatCount, recovery: pane, modelCatalog } = source;
  const retirement = computed(() => pane()?.failureRetirement?.(failure().runId));
  const retired = computed(() => retirement() !== undefined);
  const retiredTitle = computed(() =>
    retired()
      ? readRetiredChatFailureTitle(failure(), repeatCount(), retirement() === "inline")
      : undefined,
  );
  const activeRecovery = computed(() => {
    const recovery = pane();
    return recovery?.failureActionsRunId === failure().runId && !recovery.runActive && !retired()
      ? recovery
      : undefined;
  });
  const claudeRateLimit = computed(() => {
    const { cause, summaryAsTitle } = failure();
    return (
      cause?.provider === "claude-cli" &&
      cause.failoverReason === "rate_limit" &&
      (!cause.code || cause.code === CLAUDE_FIVE_HOUR_LIMIT_CODE) &&
      !summaryAsTitle
    );
  });

  const resetAt = computed(() => failure().cause?.rateLimitResetAt);
  // The clock rests when no reset is ahead.
  const resetAhead = linkedSignal(() => (resetAt() ?? 0) > Date.now());
  const now = createVisibleTime(1_000, {
    active: () => resetAhead() && Boolean(activeRecovery()),
  });
  const resetPending = computed(() => {
    const deadline = resetAt();
    return deadline !== undefined && Boolean(activeRecovery()) && deadline > now();
  });
  effect(() => {
    if ((resetAt() ?? 0) <= now()) {
      resetAhead.set(false);
    }
  });
  const retryDay = computed(() => {
    const deadline = resetAt();
    if (deadline === undefined || !resetPending()) {
      return undefined;
    }
    const today = new Date(now());
    const reset = new Date(deadline);
    return reset.toDateString() === today.toDateString()
      ? undefined
      : reset.getFullYear() === today.getFullYear()
        ? "day"
        : "year";
  });
  const retryTime = computed(() => {
    const day = retryDay();
    const reset = new Date(resetAt() ?? 0);
    const locale = getLocale();
    const time = reset.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
    if (!day) {
      return time;
    }
    const date = reset.toLocaleDateString(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: day === "year" ? "numeric" : undefined,
    });
    return `${time} (${date})`;
  });
  const retryDate = computed(() => new Date(resetAt() ?? 0).toLocaleString(getLocale()));
  const waiting = computed((): ChatRunFailureWait | undefined => {
    const timer = activeRecovery()?.retryTimer;
    const deadline = resetAt();
    return timer?.runId === failure().runId && deadline !== undefined
      ? {
          resetAt: deadline,
          time: retryTime(),
          dated: Boolean(retryDay()),
          title: retryDate(),
          cancel: timer.cancel,
        }
      : undefined;
  });

  const modelsAction = computed(() => {
    const { runId, cause } = failure();
    return cause && activeRecovery()?.runFailureModelsAction?.(runId, cause.provider);
  });
  const presentation = computed(() => {
    const recovery = activeRecovery();
    return readChatFailurePresentation(failure(), modelCatalog(), {
      startNewSession: Boolean(recovery?.onStartNewSession),
      openModels: () => Boolean(modelsAction()),
      chooseModel: Boolean(recovery?.onChooseRunFailureModel),
    });
  });

  /** The way to go on without the reset, for example with other credentials. */
  const continueRun = computed(() => {
    const recovery = activeRecovery();
    const notice = failure();
    if (!recovery || !usesProviderModelRecovery(notice)) {
      return undefined;
    }
    const resetRetry = notice.cause?.rateLimitResetAt !== undefined && Boolean(recovery.onRetryRun);
    return !resetRetry || resetPending() ? recovery.providerFailureContinue?.(notice) : undefined;
  });

  const actions = computed((): readonly ChatRunFailureAction[] => {
    const futureReset = resetPending();
    const recovery = activeRecovery();
    if (!recovery) {
      return [];
    }
    // Bind the displayed failure: an open confirmation must not retarget a newer run.
    const notice = failure();
    const initialRunId = notice.runId;
    const initialUpdateSummary =
      notice.cause?.code === HARNESS_UPDATE_REQUIRED_CODE ? notice.summary : undefined;
    const canRecoverWithModel = usesProviderModelRecovery(notice);
    const deadline = notice.cause?.rateLimitResetAt;
    const retry = () => activeRecovery()?.onRetryRun?.(initialRunId);
    const shown = presentation();
    const requested: readonly RunFailureRecovery[] =
      notice.summaryAsTitle && !notice.cause && !shown ? [] : requestedFailureRecoveries(shown);
    const handler = {
      retry:
        !canRecoverWithModel && recovery.onRetryRun && isSingleFailure(repeatCount())
          ? retry
          : undefined,
      choose_model:
        (canRecoverWithModel || requested.includes("choose_model")) &&
        recovery.onChooseRunFailureModel
          ? () => activeRecovery()?.onChooseRunFailureModel?.(initialRunId)
          : undefined,
      start_new_session: recovery.onStartNewSession
        ? () => activeRecovery()?.onStartNewSession?.(initialRunId, initialUpdateSummary)
        : undefined,
      refresh: recovery.onRefreshRunFailure
        ? () => activeRecovery()?.onRefreshRunFailure?.(initialRunId)
        : undefined,
    };
    const admitted: ChatRunFailureAction[] = [];
    const add = (id: keyof typeof handler) => {
      const run = handler[id];
      if (run) {
        admitted.push({ id, run });
      }
    };
    add("choose_model");
    const goOn = continueRun();
    if (goOn) {
      admitted.push({ id: "continue", run: goOn });
    }
    const chatAction = requested.find(
      (id) => id !== "open_models" && id !== "choose_model" && Boolean(handler[id]),
    );
    if (chatAction && chatAction !== "open_models") {
      add(chatAction);
    }
    if (requested.includes("open_models") && modelsAction()) {
      admitted.push({ id: "open_models", run: () => modelsAction()?.() });
    }
    if (deadline !== undefined && recovery.onRetryRun && !goOn) {
      const timer = recovery.retryTimer;
      if (futureReset && timer) {
        if (timer.prepare(initialRunId, deadline, retry)) {
          admitted.push({
            id: "schedule_retry",
            label: t("chat.recovery.tryAt", { time: retryTime() }),
            title: retryDate(),
            run: () => timer.prepare(initialRunId, deadline, retry)?.(),
          });
        }
      } else if (!futureReset || !claudeRateLimit()) {
        admitted.push({ id: "retry", run: retry });
      }
    }
    return admitted;
  });

  // A run that the person let retry by itself starts its wait without another click.
  effect(() => {
    const recovery = activeRecovery();
    const { runId, cause } = failure();
    const deadline = cause?.rateLimitResetAt;
    const onRetryRun = recovery?.onRetryRun;
    const timer = recovery?.retryTimer;
    if (
      !timer ||
      !onRetryRun ||
      deadline === undefined ||
      cause?.failoverReason !== "rate_limit" ||
      !resetPending() ||
      continueRun()
    ) {
      return;
    }
    const arm = timer.prepare(runId, deadline, () => onRetryRun(runId), true);
    untracked(() => arm?.());
  });

  const detail = computed(() => failure().summary.split(ERROR_DETAILS_SEPARATOR)[1]);
  const oldLimit = computed(() => {
    const text = detail();
    return claudeRateLimit() && text ? readStandaloneClaudeLimitReset(text) : undefined;
  });
  const claudeLimitTitle = () => {
    const old = oldLimit();
    return failure().cause?.code === CLAUDE_FIVE_HOUR_LIMIT_CODE ||
      (old?.kind ?? old?.plan)?.toLowerCase() === "5-hour"
      ? t("chat.recovery.claudeFiveHourLimit")
      : t("chat.recovery.claudeRateLimit");
  };

  return {
    title: computed(() => {
      if (retired()) {
        return retiredTitle();
      }
      return claudeRateLimit()
        ? claudeLimitTitle()
        : readChatFailureTitle(failure(), presentation());
    }),
    card: claudeRateLimit,
    description: computed(() => {
      if (claudeRateLimit()) {
        return undefined;
      }
      const shown = presentation();
      return actions().length ? describeRunFailureRecovery(shown) : shown?.description;
    }),
    details: computed(() => (oldLimit() ? undefined : detail())),
    actions,
    waiting,
    feedback: computed(() => {
      const recovery = retired() ? undefined : pane();
      const agentId = recovery?.currentAgentId ?? recovery?.fullMessageAgentId;
      return recovery?.sessionKey && agentId
        ? {
            sessionKey: recovery.sessionKey,
            agentId,
            runId: failure().runId,
            repeatCount: repeatCount() ?? 1,
          }
        : undefined;
    }),
    usageDetails: computed(() => pane()?.readUsageLimitDetails?.(failure().runId)),
  };
}
