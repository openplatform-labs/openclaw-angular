import type { Signal } from "@angular/core";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type {
  ChatComposerState,
  ChatGoalState,
  ComposerDictationState,
} from "../../../pages/chat/composer-state";
import type { SlashArgumentProps } from "./slash-arguments";

/** What the editor reads of the view model of a pane. `PaneChatProps` has all of it. */
export type ComposerEditorProps = Pick<
  ChatComposerProps,
  | "sessionKey"
  | "connected"
  | "canSend"
  | "canCompose"
  | "modelRequiredReason"
  | "submitDisabledReason"
  | "submitPending"
  | "disabledReason"
  | "assistantName"
  | "sendShortcut"
  | "followUpMode"
  | "canSteerNow"
  | "suggestionComposer"
  | "mentionsUnsupported"
  | "mentionDirectory"
  | "canAbort"
  | "onAbort"
  | "onCancelScheduledRetry"
  | "queue"
  | "displayQueue"
  | "pausedQueueIds"
  | "onQueueSteer"
  | "onSend"
  | "onTypingChange"
  | "runStatus"
  | "runActive"
  | "startupStatus"
  | "sending"
  | "realtimeTalkActive"
  | "composerPredictions"
  | "gatewayClient"
  | "currentSessionId"
  | "getTranscriptElement"
> &
  SlashArgumentProps;

/** The draft. `ChatComposerState` has all of it. */
export type ComposerEditorDraft = Pick<
  ChatComposerState,
  | "draft"
  | "mentions"
  | "attachments"
  | "pendingAttachmentReads"
  | "replyTarget"
  | "recalling"
  | "element"
  | "setDraft"
  | "noteEdit"
  | "historyKey"
> & {
  readonly controller: { attachmentControls(): ChatAttachmentControlsProps };
};

export interface ComposerEditorOptions {
  readonly props: Signal<ComposerEditorProps>;
  readonly composer: ComposerEditorDraft;
  readonly goal: Pick<
    ChatGoalState,
    "mode" | "submitting" | "activateDraft" | "restoreCommand" | "cancel" | "submit"
  >;
  /** Left out where the composer has no microphone. */
  readonly dictation?: Pick<ComposerDictationState, "snapshot">;
  readonly paneId: Signal<string>;
  /** Agent and session. Another value gets another textarea, and ends an open composition. */
  readonly scopeKey: Signal<string>;
  /** The path of the application, which session links in the text start with. */
  readonly basePath: string;
  /** What was submitted before this editor existed. */
  readonly handoff?: {
    readonly queuedSubmit: Signal<string | null>;
    clearQueuedSubmit(): void;
  };
}
