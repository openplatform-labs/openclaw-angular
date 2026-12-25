import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type { ChatComposerCapabilityMenuProps } from "@ui/pages/chat/composer-capability-types.ts";
import type { PermissionControl } from "../../../../pages/chat/session-features";
import type { ChatPaneModelControl } from "../../../../pages/chat/session-features/substitutes/chat-pane-model-control";
import type { ComposerMenuProps } from "../../../composer-menus";
import type { ComposerGoalProps, ProgressCardProps } from "../../../questions-approvals";
import type { ComposerVoiceProps } from "../../../voice/session";
import type { ComposerEditorProps, ComposerWidthOptions } from "../../editor";
import type { RunActionProps } from "../actions/run-actions";
import type { ComposerPhoneProps } from "../phone/composer-phone";
import type { ChatQueueControls } from "../queue/chat-queue-model";
import type { ReplyPreviewSource } from "../reply/composer-reply-preview";
import type { ComposerRunStatusProps } from "../status/composer-run-status";

type SourceProps = Pick<
  ChatComposerProps,
  | "canCompose"
  | "composerPresented"
  | "contextGateway"
  | "contextUsage"
  | "compactionStatus"
  | "disabledBanner"
  | "disabledReason"
  | "disabledReasonAction"
  | "disabledReasonBusy"
  | "disabledReasonExpandable"
  | "disabledReasonTone"
  | "fallbackStatus"
  | "getMentions"
  | "incognito"
  | "mentions"
  | "onClearReply"
  | "onCompact"
  | "onComposerFloatRef"
  | "onComposerShellRef"
  | "onOpenContext"
  | "progressCardVisibility"
  | "providerUsage"
  | "replyTarget"
  | "sessionAdmitted"
  | "toolOverrides"
>;

/**
 * Everything that the composer reads. `composerProps` of a `ChatView` has all of it, and so has
 * `ChatComposerProps` of ui/src after `adaptComposerProps`.
 */
export type ComposerViewProps = SourceProps &
  ChatAttachmentControlsProps &
  ChatQueueControls &
  ComposerEditorProps &
  ComposerGoalProps &
  ComposerMenuProps &
  ComposerPhoneProps &
  ComposerRunStatusProps &
  ComposerVoiceProps &
  ComposerWidthOptions &
  ProgressCardProps &
  ReplyPreviewSource &
  RunActionProps & {
    /** `controls.model` of the settings of the session. */
    readonly composerControls?: ReturnType<typeof ChatPaneModelControl>;
    readonly permissionPicker?: PermissionControl;
    /** The skills and MCP servers of the plus menu. */
    readonly capabilityMenu?: ChatComposerCapabilityMenuProps;
  };
