import { computed, linkedSignal, untracked, type Signal } from "@angular/core";
import type { SessionGoal } from "@ui/api/types.ts";
import { registerChatGoalsOptionalEnglish } from "@ui/i18n/locales/en-chat-goals-optional.ts";
import type { ChatGoalActionHandler } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { IconName } from "../../../../shared/ui/icons";

registerEnglishCatalog(registerChatGoalsOptionalEnglish);

const ACTIONS = ["edit", "pause", "resume", "clear"] as const;
const ICONS = {
  edit: "pencil",
  pause: "pauseFilled",
  resume: "playRounded",
  clear: "trashSimple",
} as const satisfies Record<(typeof ACTIONS)[number], IconName>;

/** The longest note that goes with a retry. */
export const GOAL_NOTE_LIMIT = 2_000;

export type GoalActionKind = (typeof ACTIONS)[number];

export interface GoalActionsProps {
  readonly goal: SessionGoal;
  readonly sessionId?: string;
  /** False while the connection, the rights or a running request do not allow it. */
  readonly canAct: boolean;
  /** Undefined while an active goal cannot be resumed at all. */
  readonly resumeBusy?: boolean;
  readonly resuming?: boolean;
  readonly onGoalAction?: ChatGoalActionHandler;
  readonly onGoalEdit?: (goal: SessionGoal) => void;
}

export interface GoalActionRow {
  readonly kind: GoalActionKind;
  readonly icon: IconName;
  /** The short word in the button. */
  readonly text: string;
  readonly label: string;
  /** Why it is off, or else the label. */
  readonly tooltip: string;
  readonly disabled: boolean;
}

/** Asks before a blocked goal starts another turn. */
export interface GoalResumeDialog {
  readonly title: string;
  readonly description: string;
  readonly lastNote: { readonly label: string; readonly text: string } | undefined;
  readonly noteLabel: string;
  readonly noteLimit: number;
  /** Has the focus at first. */
  readonly keepLabel: string;
  readonly retryLabel: string;
}

export interface GoalActions {
  readonly rows: Signal<readonly GoalActionRow[]>;
  run(kind: GoalActionKind): void;
  /** Null while there is nothing to ask. */
  readonly resumeDialog: Signal<GoalResumeDialog | null>;
  keepBlocked(): void;
  retry(note: string): void;
}

/** Port of `ChatGoalActions` in ui/src/pages/chat/components/chat-composer-goal.tsx. */
export function createGoalActions(props: Signal<GoalActionsProps | null>): GoalActions {
  const shows = (current: GoalActionsProps, kind: GoalActionKind): boolean => {
    const { goal } = current;
    if (current.resuming || !current.canAct || !current.onGoalAction) {
      return false;
    }
    switch (kind) {
      case "edit":
        return Boolean(current.onGoalEdit) && goal.status !== "complete";
      case "pause":
        return goal.status === "active";
      case "resume":
        return goal.status !== "active" || current.resumeBusy === false;
      case "clear":
        return true;
    }
  };
  /** The question belongs to one blockade of one goal. */
  const blockade = computed(() => {
    const current = props();
    return current?.goal.status === "blocked" && !current.resumeBusy && shows(current, "resume")
      ? JSON.stringify([current.sessionId, current.goal.id, current.goal.blockedAt])
      : undefined;
  });
  const asking = linkedSignal({ source: blockade, computation: () => false });

  return {
    rows: computed(() => {
      const current = props();
      if (!current) {
        return [];
      }
      return ACTIONS.filter((kind) => shows(current, kind)).map((kind): GoalActionRow => {
        const label = t(`chat.goals.${kind}`);
        const busy = kind === "resume" && Boolean(current.resumeBusy);
        return {
          kind,
          icon: ICONS[kind],
          text: t(`chat.goals.${kind}Chip`),
          label,
          tooltip: busy ? t("chat.goals.busy") : label,
          disabled: busy,
        };
      });
    }),
    run(kind) {
      const current = untracked(props);
      if (!current || !shows(current, kind) || (kind === "resume" && current.resumeBusy)) {
        return;
      }
      if (kind === "edit") {
        current.onGoalEdit?.(current.goal);
      } else if (kind === "resume" && current.goal.status === "blocked") {
        asking.set(true);
      } else {
        current.onGoalAction?.(current.goal.id, kind);
      }
    },
    resumeDialog: computed(() => {
      const goal = props()?.goal;
      if (!goal || !blockade() || !asking()) {
        return null;
      }
      const note = goal.lastStatusNote?.trim();
      return {
        title: t("chat.goals.blockedResumeTitle"),
        description: t(
          note ? "chat.goals.blockedResumeDescription" : "chat.goals.blockedResumeWithoutNote",
        ),
        lastNote: note ? { label: t("chat.goals.lastGoalNote"), text: note } : undefined,
        noteLabel: t("chat.goals.resumeContext"),
        noteLimit: GOAL_NOTE_LIMIT,
        keepLabel: t("chat.goals.keepBlocked"),
        retryLabel: t("chat.goals.retryGoal"),
      };
    }),
    keepBlocked: () => asking.set(false),
    retry(note) {
      const current = untracked(props);
      if (current && untracked(blockade) && untracked(asking)) {
        asking.set(false);
        current.onGoalAction?.(current.goal.id, "resume", note.trim() || undefined);
      }
    },
  };
}
