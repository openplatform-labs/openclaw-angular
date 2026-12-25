import { computed, untracked, type Signal } from "@angular/core";
import { normalizeChatSendShortcut } from "@ui/app/settings.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatGoalsEnglish } from "@ui/i18n/locales/en-chat-goals.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { isMobileBrowserPlatform } from "@ui/lib/browser-platform.ts";
import { canSubmitBeforeChatHistory } from "@ui/lib/chat/commands.ts";
import {
  isApplePlatform,
  KEYBOARD_SHORTCUT_COMBOS,
  type KeyboardShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { chatGoalCreationObjective } from "@ui/pages/chat/chat-goals.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type { KbdKeys } from "../../../../shared/ui/kbd";
import type { ComposerVoice, VoiceDictation } from "../../../voice/session";
import type { ComposerEditor } from "../../editor";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatGoalsEnglish);
registerEnglishCatalog(registerChatSessionSharingEnglish);
registerEnglishCatalog(registerSessionNavigationEnglish);

/** What the buttons read of the view model of a pane. `PaneChatProps` has all of it. */
export type RunActionProps = Pick<
  ChatComposerProps,
  | "sending"
  | "stream"
  | "selectedSession"
  | "startupStatus"
  | "submitDisabledReason"
  | "submitPending"
  | "attachmentReads"
  | "followUpMode"
  | "sendShortcut"
  | "suggestionComposer"
  | "realtimeTalkActive"
  | "onToggleRealtimeTalk"
>;

export type SendTooltip =
  | { readonly text: string }
  | {
      readonly text?: undefined;
      readonly label: string;
      readonly combo: KeyboardShortcutCombo;
      /** What the shortcut with Command or Control does during a run. */
      readonly alternate: { readonly label: string; readonly keys: KbdKeys } | undefined;
    };

export interface SendAction {
  /** "Send", "Steer" or "Queue", or what a goal is submitted with. */
  readonly label: string;
  /** The accessible name: why nothing can be sent, or what the button does. */
  readonly name: string;
  readonly disabled: boolean;
  readonly sending: boolean;
  /** Shows the spinner. */
  readonly waiting: boolean;
  /** For `aria-busy`: also while files are read. */
  readonly busy: boolean;
  readonly tooltip: SendTooltip;
}

/** The button at the end of the composer. There is one at a time, and none during a Talk. */
export type PrimaryAction = "send" | "stop" | "talk" | "dictation-send" | "none";

export interface RunActions {
  readonly primary: Signal<PrimaryAction>;
  readonly send: Signal<SendAction>;
  /** Stops the run, or the retry that waits. The button is disabled while this is undefined. */
  readonly stop: Signal<(() => void) | undefined>;
  /** The session is starting, so its run can be stopped beside the message that is ready. */
  readonly stopBeside: Signal<boolean>;
  readonly submit: (event?: Event) => void;
  readonly dictation: Signal<VoiceDictation | undefined>;
  readonly startTalk: () => void;
}

/** Port of the button logic in ui/src/pages/chat/components/chat-composer-controls.tsx. */
export function createRunActions(options: {
  editor: ComposerEditor;
  props: Signal<RunActionProps>;
  /** What the button says while a goal is written, in place of "Send". */
  goalLabel?: Signal<string | undefined>;
  voice?: ComposerVoice;
}): RunActions {
  const { editor, props, goalLabel, voice } = options;
  const { composer, goal } = editor.options;

  const draft = editor.text.shown;
  const streaming = computed(() => props().stream !== null);
  const running = computed(() => props().sending || streaming());
  const replacesGoal = computed(
    () =>
      running() &&
      props().selectedSession?.goal?.status === "active" &&
      (goal.mode()?.action === "start" || chatGoalCreationObjective(draft()) !== undefined),
  );
  const submissionLabel = computed(() =>
    replacesGoal() ? t("chat.goals.replace") : goalLabel?.(),
  );
  const sending = computed(() => props().sending && !replacesGoal());
  const canStop = computed(() => editor.submit.abortable() || editor.submit.stop() !== undefined);
  const hasFiles = computed(
    () =>
      !props().suggestionComposer &&
      composer.attachments().some((attachment) => !attachment.workContext),
  );
  const canSubmit = computed(() => {
    // `canSubmit` is asked in handlers too, so it does not track what it reads.
    submitInputs();
    return editor.submit.canSubmit(draft());
  });
  const submitInputs = computed(
    () => [
      editor.options.props(),
      composer.attachments(),
      composer.mentions(),
      composer.pendingAttachmentReads(),
      editor.mentionsUnsupported(),
      editor.locked(),
      goal.mode(),
      goal.submitting(),
      editor.menus()?.blocksSubmit(),
    ],
    { equal: () => false },
  );
  const hasContent = computed(() => Boolean(draft().trim()) || hasFiles());
  /** Text for the history can be sent before the history is there. */
  const waitReason = computed(() =>
    canSubmit() && canSubmitBeforeChatHistory(draft())
      ? null
      : (props().submitDisabledReason ?? null),
  );
  const sendable = computed(() => hasContent() && canSubmit() && !sending() && !waitReason());

  const send = computed((): SendAction => {
    const { followUpMode, submitPending, suggestionComposer, attachmentReads } = props();
    const [labelKey, nameKey] = suggestionComposer
      ? (["chat.sessionSuggestions.suggest", "chat.sessionSuggestions.suggestMessage"] as const)
      : !editor.submit.abortable() || followUpMode === undefined || followUpMode === "interrupt"
        ? (["chat.runControls.send", "chat.runControls.sendMessage"] as const)
        : followUpMode === "steer"
          ? (["chat.queue.steer", "chat.followUpModeSteer"] as const)
          : (["chat.runControls.queue", "chat.runControls.queueMessage"] as const);
    const label = submissionLabel() ?? t(labelKey);
    const preparing = composer.pendingAttachmentReads() > 0;
    const video = attachmentReads?.videoPreparationStatus;
    const waiting = sending() || Boolean(waitReason() && submitPending);
    const status =
      waitReason() ??
      (sending()
        ? t("chat.composer.sendingMessage")
        : hasContent()
          ? null
          : t("chat.composer.emptyHint"));
    return {
      label,
      name: status ?? submissionLabel() ?? t(nameKey),
      disabled: composer.recalling() || !sendable(),
      sending: sending(),
      waiting,
      busy: waiting || (video?.busy ?? preparing),
      tooltip: preparing
        ? { text: video?.message ?? t("chat.composer.preparingAttachments") }
        : isMobileBrowserPlatform() || status !== null
          ? { text: status ?? label }
          : {
              label,
              combo:
                normalizeChatSendShortcut(props().sendShortcut) === "modifier-enter"
                  ? KEYBOARD_SHORTCUT_COMBOS.modifiedEnter
                  : KEYBOARD_SHORTCUT_COMBOS.sendMessage,
              alternate: alternate(),
            },
    };
  });
  const alternate = () => {
    const mode = editor.submit.alternateFollowUpMode();
    return mode && canSubmit() && hasContent()
      ? {
          label: t(mode === "queue" ? "chat.runControls.queue" : "chat.queue.steer"),
          keys: isApplePlatform()
            ? t("chat.sendShortcutModifierEnter")
            : KEYBOARD_SHORTCUT_COMBOS.modifiedEnter,
        }
      : undefined;
  };

  const dictating = computed(() => voice?.dictation()?.snapshot().active === true);
  const talking = computed(() => props().realtimeTalkActive === true);
  return {
    primary: computed((): PrimaryAction => {
      if (talking()) {
        return canStop() ? "stop" : "none";
      }
      if (dictating()) {
        return !props().submitDisabledReason || canSubmitBeforeChatHistory(draft())
          ? "dictation-send"
          : "send";
      }
      if (canStop() && !sendable()) {
        return "stop";
      }
      return voice?.canStartTalk() &&
        !running() &&
        !canStop() &&
        !submissionLabel() &&
        composer.pendingAttachmentReads() === 0 &&
        !draft() &&
        !hasFiles()
        ? "talk"
        : "send";
    }),
    send,
    stop: editor.submit.stop,
    stopBeside: computed(
      () =>
        props().startupStatus?.phase === "waiting_for_state" &&
        canStop() &&
        sendable() &&
        !talking() &&
        !dictating(),
    ),
    submit: (event) => {
      const { element } = composer;
      const text = element.value ?? untracked(composer.draft);
      // The button leaves the focus to the text, so nothing else ends the word that is composed.
      if (untracked(element.composing) && editor.submit.canSubmit(text)) {
        element.textarea?.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
      }
      editor.submit.submit(text, event);
    },
    dictation: computed(() => voice?.dictation()),
    startTalk: () => voice?.toggleTalk(),
  };
}
