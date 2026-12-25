import { computed, signal, untracked, type Signal } from "@angular/core";
import type { SessionGoal } from "@ui/api/types.ts";
import type {
  ChatGoalActionHandler,
  ChatGoalDraftMode,
  ChatGoalPending,
} from "@ui/lib/chat/chat-types.ts";
import type { SlashCommandDef } from "@ui/lib/chat/commands.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-agent-id.ts";
import {
  bindChatGoalActions,
  chatGoalOperations,
  chatGoalPending,
  chatGoalResumeBusy,
  isChatGoalCreationDraft,
  submitChatGoalDraft,
} from "@ui/pages/chat/chat-goals.ts";
import { subscribeChatOutboxQueue } from "@ui/pages/chat/chat-outbox-queue.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { captureChatInputDraft } from "@ui/pages/chat/input-history.ts";
import { isPastedTextAttachment } from "@ui/pages/chat/pasted-text-card.ts";
import { storeSignal } from "../../../core/state/store-signal";
import type { ChatComposerState } from "./chat-composer-state";

export interface ChatGoalStateInput {
  state: ChatPageHost;
  composer: ChatComposerState;
  /** False for catalog sessions and for viewers who can only suggest. */
  nativeConversation: () => boolean;
  /** Whether the composer may send now. Typing "/goal ..." starts a goal draft only then. */
  canSend: () => boolean;
}

export interface ChatGoalState {
  /** The selected session's goal. */
  readonly goal: Signal<SessionGoal | null>;
  /** The pause, resume, edit or clear request that the Gateway has not answered yet. */
  readonly pending: Signal<ChatGoalPending | undefined>;
  /** Resuming has to wait for running or queued work. */
  readonly resumeBusy: Signal<boolean>;
  /**
   * Pauses, resumes or clears the goal. Take the handler together with the goal that is shown: it
   * ignores a goal, session or agent that has been replaced since.
   */
  readonly run: Signal<ChatGoalActionHandler>;

  /** Goal text is being written in the composer. */
  readonly mode: Signal<ChatGoalDraftMode | null>;
  readonly submitting: Signal<boolean>;
  /** Without a goal, starts a new one. False when goals cannot be written now. */
  begin(goal?: SessionGoal): boolean;
  /** Turns a typed "/goal ..." into a goal draft. True when nothing is left to send. */
  activateDraft(text: string, submitting?: boolean): boolean;
  /** For the slash menu. */
  activateCommand(command: SlashCommandDef, inline: boolean, objective?: string): boolean;
  /** Puts "/goal " back into an emptied draft that began as that command. */
  restoreCommand(): boolean;
  /** Leaves goal mode and brings back the text it replaced. */
  cancel(): void;
  submit(submissionAction?: Event): Promise<void>;
}

/** Goal actions and goal drafts of one page state. Create it in an injection context. */
export function createChatGoalState(input: ChatGoalStateInput): ChatGoalState {
  const { state, composer } = input;
  const { element } = composer;
  const run = chatRunPresentation(state);
  const revision = () => undefined;
  const operationsChanged = storeSignal(chatGoalOperations(state), revision);
  const queueChanged = storeSignal(
    { subscribe: (notify) => subscribeChatOutboxQueue(state, notify) },
    revision,
  );
  const runChanged = storeSignal({ subscribe: (notify) => run.subscribeNonText(notify) }, revision);
  const submission = signal<ChatGoalDraftMode | null>(null);

  const live = () => state.chatGoalDraftMode ?? null;
  const submittingNow = (mode: ChatGoalDraftMode | null) =>
    mode !== null && untracked(submission) === mode;
  const replaceDraft = (text: string) => {
    composer.setDraft(text);
    element.write(text);
  };
  const focus = () => queueMicrotask(() => element.focus());

  const begin = (goal?: SessionGoal, commandObjective?: string): boolean => {
    const current = live();
    if (!input.nativeConversation() || current?.action === "edit" || submittingNow(current)) {
      return false;
    }
    const { textarea } = element;
    const previous = element.value ?? state.chatMessage;
    const selection =
      commandObjective !== undefined && textarea
        ? {
            start: textarea.selectionStart,
            end: textarea.selectionEnd,
            direction: textarea.selectionDirection,
          }
        : null;
    const sessionId = state.currentSessionId;
    composer.setGoalMode({
      ...(sessionId ? { sessionId } : {}),
      ...(goal
        ? {
            action: "edit",
            goalId: goal.id,
            previousDraft: captureChatInputDraft(previous, state.chatMentions),
          }
        : {
            action: "start",
            ...(commandObjective !== undefined ? { fromCommand: true } : {}),
          }),
    });
    replaceDraft(goal?.objective ?? commandObjective ?? "");
    if (selection && commandObjective !== undefined) {
      const consumed = previous.length - commandObjective.length;
      element.select(
        Math.max(0, selection.start - consumed),
        Math.max(0, selection.end - consumed),
        selection.direction,
      );
    }
    focus();
    return true;
  };

  const restoreCommand = (): boolean => {
    const current = live();
    if (current?.action !== "start" || !current.fromCommand || submittingNow(current)) {
      return false;
    }
    composer.setGoalMode(null);
    replaceDraft("/goal ");
    element.select(6, 6);
    focus();
    return true;
  };

  return {
    goal: computed(() => {
      runChanged();
      return selectedChatSessionRow(state)?.goal ?? null;
    }),
    pending: computed(() => {
      operationsChanged();
      return chatGoalPending(state);
    }),
    resumeBusy: computed(() => {
      runChanged();
      queueChanged();
      return chatGoalResumeBusy(state, selectedChatSessionRow(state));
    }),
    run: computed(() => {
      runChanged();
      const agentId = resolveChatAgentId(state);
      const { goal } = selectedChatSessionRow(state) ?? {};
      return bindChatGoalActions(state, goal, () => resolveChatAgentId(state) === agentId);
    }),
    mode: composer.goalMode,
    submitting: computed(() => {
      const mode = composer.goalMode();
      return mode !== null && submission() === mode;
    }),

    begin: (goal) => begin(goal),
    activateDraft(text, submitting = false) {
      const current = live();
      if (submittingNow(current)) {
        return false;
      }
      if (current) {
        if (!submitting && text.length === 0) {
          restoreCommand();
        }
        return false;
      }
      if (!state.connected || !input.canSend()) {
        return false;
      }
      if (isChatGoalCreationDraft(text)) {
        const objective = text.replace(/^\s*\/goal\s+(?:(?:start|set|create)\s)?/iu, "");
        return begin(undefined, objective) && !objective.trim();
      }
      return submitting && /^\s*\/goal(?:\s+(?:start|set|create))?\s*$/iu.test(text)
        ? begin(undefined, "")
        : false;
    },
    activateCommand: (command, inline, objective) =>
      command.key === "goal" && command.source === "native" && !inline
        ? begin(undefined, objective)
        : false,
    restoreCommand,
    cancel() {
      const current = live();
      if (current && !submittingNow(current)) {
        composer.setGoalMode(null);
        focus();
      }
    },
    async submit(submissionAction) {
      const current = live();
      const objective = element.value ?? state.chatMessage;
      if (!current || !input.nativeConversation() || submittingNow(current)) {
        return;
      }
      if (
        !objective.trim() &&
        (current.action === "edit" || !state.chatAttachments.some(isPastedTextAttachment))
      ) {
        return;
      }
      const { sessionKey } = state;
      const agentId = resolveChatAgentId(state);
      composer.commitLiveDraft();
      submission.set(current);
      try {
        const submitted = await submitChatGoalDraft(
          state,
          {
            ...(current.sessionId ? { sessionId: current.sessionId } : {}),
            ...(current.action === "start"
              ? { action: "start", objective }
              : { action: "edit", goalId: current.goalId, objective }),
          },
          submissionAction,
        );
        if (
          submitted &&
          live() === current &&
          state.sessionKey === sessionKey &&
          resolveChatAgentId(state) === agentId
        ) {
          composer.setGoalMode(null);
        }
      } finally {
        submission.update((mode) => (mode === current ? null : mode));
      }
    },
  };
}
