import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, viewChild } from "@angular/core";
import type { MessageGroup as MessageGroupData } from "@ui/lib/chat/chat-types.ts";
import { participantPalette } from "@ui/lib/reactive/participant-palette.ts";
import type { ChatMessageGroupOptions } from "../../tools/rich-cards/message-views";
import { ChatAuthorAvatar } from "./chat-author-avatar";
import { ChatAvatar, ForwardedAvatar } from "./chat-avatar";
import { MessageMeta } from "./chat-timestamp";
import { ForwardedAttribution } from "./forwarded-attribution";
import { FramedMessage } from "./framed-message";
import { GroupMessageReactions, messageReactions } from "./group-message-reactions";
import { prepareGroupFrame } from "./group-options";
import { MessageActionsRow, SenderIdentity, UserFooterActions } from "./group-parts";
import { useMessageStyles } from "./message-styles";
import { ReplyConnector, ReplyLineView } from "./reply-line";
import { ChatSendStatus, ChatSteerNow } from "./send-status";
import { StreamGroupParts } from "./stream-parts";

/** The messages that one sender wrote together, with avatar, name, time and buttons. */
@Component({
  selector: "app-framed-message-group",
  imports: [
    ChatAuthorAvatar,
    ChatAvatar,
    ChatSendStatus,
    ChatSteerNow,
    ForwardedAttribution,
    ForwardedAvatar,
    FramedMessage,
    GroupMessageReactions,
    MessageActionsRow,
    MessageMeta,
    NgTemplateOutlet,
    ReplyConnector,
    ReplyLineView,
    SenderIdentity,
    StreamGroupParts,
    UserFooterActions,
  ],
  templateUrl: "./framed-message-group.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FramedMessageGroup {
  readonly group = input.required<MessageGroupData>();
  readonly options = input.required<ChatMessageGroupOptions>();

  protected readonly frame = computed(() => prepareGroupFrame(this.group(), this.options()));
  protected readonly className = computed(() =>
    this.frame()
      .className.flatMap((entry) =>
        typeof entry === "string"
          ? [entry]
          : Object.entries(entry).flatMap(([name, on]) => (on ? [name] : [])),
      )
      .join(" "),
  );
  protected readonly palette = computed(() => {
    const { normalizedRole, isForwarded, senderHue } = this.frame();
    return normalizedRole === "user" || isForwarded
      ? participantPalette.read()?.style(senderHue)
      : undefined;
  });

  /** The agent that wrote the messages, if it is not the agent of this chat. */
  private readonly agentSenderId = computed(() => {
    const identity = this.group().sender?.identity;
    return identity?.type === "agent" ? identity.id : undefined;
  });
  protected readonly forwardedAvatar = computed(() =>
    this.frame().isForwarded || this.agentSenderId()
      ? { agentId: this.group().senderSession?.agentId ?? this.agentSenderId() }
      : undefined,
  );
  protected readonly assistant = computed(() => {
    const { options, assistantName } = this.frame();
    return {
      agentId: options.agentId,
      name: assistantName,
      avatar: options.assistantAvatar ?? null,
      textAvatar: options.assistantTextAvatar,
    };
  });
  protected readonly user = computed(() => {
    const { options, isOwnGroup } = this.frame();
    return isOwnGroup
      ? { name: options.userName ?? null, avatar: options.userAvatar ?? null }
      : undefined;
  });
  protected readonly reply = viewChild("reply", { read: ReplyLineView });
  protected readonly connected = computed(() => {
    const { hasAvatar, replyLine } = this.frame();
    return hasAvatar && replyLine.state !== "hidden" && replyLine.state !== "reserved";
  });

  protected readonly persistentIdentity = computed(() => {
    const frame = this.frame();
    return (
      frame.normalizedRole === "user" &&
      Boolean(
        frame.visibleSources?.length ||
        frame.suggestedByLabel ||
        frame.isPeerGroup ||
        (frame.showSenderName && frame.avatarPlacement !== "footer"),
      )
    );
  });
  protected readonly hasSendStatus = computed(() => {
    const { steering, pendingSteer, options } = this.frame();
    return Boolean(steering || (pendingSteer?.sendNow && options.onSteerNow));
  });
  protected readonly reactionsId = computed(() => {
    const { rowReactions, footerActionDetails, options } = this.frame();
    const id = footerActionDetails?.reactionMessageId;
    return rowReactions && messageReactions(id, options).length > 0 ? id : undefined;
  });
  /** One status for each attempt: a new attempt waits again before it says something. */
  protected readonly sendStatuses = computed(() => {
    const { sendStatus } = this.frame();
    return sendStatus?.id ? [sendStatus] : [];
  });

  constructor() {
    useMessageStyles();
  }
}
