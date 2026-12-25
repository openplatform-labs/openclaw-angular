import { computed, type Signal } from "@angular/core";
import { registerChatGoalsOptionalEnglish } from "@ui/i18n/locales/en-chat-goals-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatGoalState } from "../../../../pages/chat/composer-state";

registerEnglishCatalog(registerChatGoalsOptionalEnglish);

export interface GoalModeView {
  /** For `aria-label` of the strip. */
  readonly label: string;
  readonly text: string;
  readonly cancelLabel: string;
  /** The goal is being sent, so it cannot be left. */
  readonly pending: boolean;
  /** For the send button, in place of "Send". */
  readonly submitLabel: string;
}

/**
 * The strip that says that the composer writes a goal. Null otherwise. `ChatGoalState` does the
 * rest: begin, cancel and submit. Port of
 * ui/src/pages/chat/components/chat-composer-goal-mode-view.tsx.
 */
export function createGoalMode(
  state: Pick<ChatGoalState, "mode" | "submitting">,
): Signal<GoalModeView | null> {
  return computed(() => {
    const mode = state.mode();
    if (!mode) {
      return null;
    }
    const editing = mode.action === "edit";
    return {
      label: t("chat.goals.composerMode"),
      text: t(editing ? "chat.goals.edit" : "chat.goals.composerMode"),
      cancelLabel: t("chat.goals.cancel"),
      pending: state.submitting(),
      submitLabel: t(editing ? "chat.goals.save" : "chat.goals.start"),
    };
  });
}
