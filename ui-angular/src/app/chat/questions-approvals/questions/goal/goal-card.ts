import { computed, signal, untracked, type Signal } from "@angular/core";
import {
  formatGoalDetail,
  formatGoalElapsed,
  formatGoalStatusLabel,
  formatGoalUsage,
  goalElapsedMs,
} from "@openclaw-src/shared/session-goal-display.js";
import type { GatewaySessionRow, SessionGoal } from "@ui/api/types.ts";
import type { ChatGoalPending } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { registerChatGoalsOptionalEnglish } from "@ui/i18n/locales/en-chat-goals-optional.ts";
import { formatGoalRunStateLabel } from "@ui/pages/chat/chat-goals.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { createVisibleTime } from "../../../../core/adapters/visible-clock";
import type { ChatGoalState } from "../../../../pages/chat/composer-state";
import type { IconName } from "../../../../shared/ui/icons";
import { createGoalActions, type GoalActions, type GoalActionsProps } from "./goal-actions";

registerEnglishCatalog(registerChatGoalsOptionalEnglish);

const STATUS_ICONS = {
  active: "target",
  paused: "pauseFilled",
  blocked: "alertTriangle",
  usage_limited: "alertTriangle",
  budget_limited: "alertTriangle",
  complete: "check",
} as const satisfies Record<SessionGoal["status"], IconName>;

export interface GoalCardProps extends GoalActionsProps {
  readonly goalRunState?: GatewaySessionRow["goalRunState"];
}

export interface GoalCardView {
  readonly goal: SessionGoal;
  /** For the colour: `resuming`, or the status of the goal. */
  readonly tone: SessionGoal["status"] | "resuming";
  /** For `aria-label` of the group. */
  readonly label: string;
  readonly busy: boolean;
  /** Undefined while a spinner stands there. */
  readonly icon: IconName | undefined;
  readonly status: string;
  /** The tooltip of the status: why the goal stands still. */
  readonly pauseReason: string | undefined;
  readonly objective: string;
  readonly note: string | undefined;
  /** The tokens. Undefined without any. */
  readonly usage: string | undefined;
  readonly expanded: boolean;
  readonly toggleLabel: string;
}

export interface GoalCard {
  /** Null without a goal. */
  readonly view: Signal<GoalCardView | null>;
  /** How long the agent has worked on it. It runs on while the goal is active. */
  readonly elapsed: Signal<string>;
  readonly actions: GoalActions;
  toggle(): void;
}

/** The time that a goal took. The clock stands still unless the goal is active and shown. */
export function createGoalElapsed(
  goal: Signal<SessionGoal | undefined>,
  shown: () => boolean = () => true,
): Signal<string> {
  const now = createVisibleTime(1_000, {
    active: () => shown() && goal()?.status === "active",
  });
  return computed(() => {
    const current = goal();
    return current ? formatGoalElapsed(goalElapsedMs(current, now())) : "";
  });
}

/** The goal of a session. Port of ui/src/pages/chat/components/chat-composer-goal.tsx. */
export function createGoalCard(props: Signal<GoalCardProps | null>): GoalCard {
  /** Another goal starts closed. */
  const expandedGoal = signal<string | undefined>(undefined);
  const expanded = computed(() => {
    const id = props()?.goal.id;
    return id !== undefined && expandedGoal() === id;
  });
  return {
    view: computed(() => {
      const current = props();
      if (!current) {
        return null;
      }
      const { goal } = current;
      const resuming = Boolean(current.resuming);
      const isExpanded = expanded();
      const status = resuming
        ? t("chat.goals.resuming")
        : goal.status === "active"
          ? formatGoalRunStateLabel(current.goalRunState)
          : formatGoalStatusLabel(goal.status);
      const note = resuming ? undefined : goal.lastStatusNote || undefined;
      return {
        goal,
        tone: resuming ? "resuming" : goal.status,
        label: resuming ? `${status}: ${goal.objective}` : formatGoalDetail(goal, status),
        busy: resuming,
        icon: resuming ? undefined : STATUS_ICONS[goal.status],
        status,
        pauseReason: goal.status !== "active" && !isExpanded ? note : undefined,
        objective: goal.objective,
        note,
        usage: formatGoalUsage(goal) || undefined,
        expanded: isExpanded,
        toggleLabel: t(isExpanded ? "chat.goals.hideDetails" : "chat.goals.showDetails"),
      };
    }),
    elapsed: createGoalElapsed(computed(() => props()?.goal)),
    actions: createGoalActions(props),
    toggle() {
      const id = untracked(props)?.goal.id;
      expandedGoal.update((current) => (current === id ? undefined : id));
    },
  };
}

export type ComposerGoalProps = Pick<
  ChatComposerProps,
  | "connected"
  | "canSend"
  | "submitDisabledReason"
  | "currentSessionId"
  | "selectedSession"
  | "mobileActivityPills"
  | "onGoalSubmit"
>;

/** The goal above the composer of a pane. */
export function createComposerGoalCard(options: {
  props: Signal<ComposerGoalProps>;
  goal: Pick<ChatGoalState, "goal" | "pending" | "resumeBusy" | "run" | "begin">;
}): GoalCard {
  const { props, goal: state } = options;
  return createGoalCard(
    computed(() => {
      const chat = props();
      const goal = state.goal();
      // On a phone a button of the activities shows it.
      if (!goal || chat.mobileActivityPills?.goal) {
        return null;
      }
      const pending: ChatGoalPending | undefined = state.pending();
      return {
        goal,
        goalRunState: chat.selectedSession?.goalRunState,
        sessionId: chat.currentSessionId ?? undefined,
        canAct:
          chat.connected &&
          chat.canSend &&
          !chat.submitDisabledReason &&
          Boolean(chat.currentSessionId) &&
          !pending,
        resumeBusy: state.resumeBusy(),
        resuming: isResuming(pending, goal),
        onGoalAction: state.run(),
        onGoalEdit: chat.onGoalSubmit ? (selected) => void state.begin(selected) : undefined,
      };
    }),
  );
}

function isResuming(pending: ChatGoalPending | undefined, goal: SessionGoal): boolean {
  return pending?.goalId === goal.id && pending.action === "resume";
}
