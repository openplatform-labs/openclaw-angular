import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
} from "@angular/core";
import type { GroupMessage } from "@ui/pages/chat/components/chat-message-group-frame.ts";
import {
  NO_REPLY_LINE,
  resolveMessageReplyLine,
} from "@ui/pages/chat/components/chat-reply-attribution.ts";
import { hasMessageActionButtons } from "../../transcript/engine/message-markdown-model";
import { EarlierMessageActions } from "./earlier-message-actions";
import { messageReactions } from "./group-message-reactions";
import type { GroupFrame } from "./group-options";
import { PreparedMessage, type PreparedMessageOptions } from "./prepared-message";
import { ReplyConnector, ReplyLineView } from "./reply-line";
import { ChatSteerRow } from "./send-status";

/** One message inside the frame of its group, with its own row of buttons if it is not the last. */
@Component({
  selector: "app-framed-message",
  imports: [
    ChatSteerRow,
    EarlierMessageActions,
    NgTemplateOutlet,
    PreparedMessage,
    ReplyConnector,
    ReplyLineView,
  ],
  templateUrl: "./framed-message.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FramedMessage {
  readonly frame = input.required<GroupFrame>();
  readonly item = input.required<GroupMessage>();
  readonly index = input.required<number>();
  /** Draws the avatar of the group. */
  readonly avatar = input.required<TemplateRef<unknown>>();

  protected readonly prepared = computed(() => this.frame().preparedMessages[this.index()]);
  protected readonly line = computed(() => {
    const { normalizedRole, options, isPeerGroup, group } = this.frame();
    const prepared = this.prepared();
    return normalizedRole === "assistant" || !prepared
      ? NO_REPLY_LINE
      : resolveMessageReplyLine(
          prepared.source.normalizedMessage,
          options.resolveReplyPreview,
          options.userId,
          isPeerGroup || group.replyShared,
        );
  });
  /** A reply of another person has the avatar, the line and the text in a row of their own. */
  protected readonly peerHoldsRow = computed(
    () => this.frame().isPeerGroup && this.line().state !== "hidden",
  );
  protected readonly options = computed((): PreparedMessageOptions => ({
    ...this.frame().options,
    isForwarded: this.frame().forwardedSource,
    replyLine: this.frame().isPeerGroup ? undefined : this.line(),
  }));
  private readonly earlier = computed(() => this.index() < this.frame().lastMessageIndex);
  protected readonly inlineAvatar = computed(() => {
    const { inlineUserAvatar, isPeerGroup, hasAvatar } = this.frame();
    return !this.peerHoldsRow() && inlineUserAvatar && (isPeerGroup || !this.earlier()) && hasAvatar
      ? this.avatar()
      : undefined;
  });

  protected readonly showActions = computed(() => {
    const { options, isTurnBlock } = this.frame();
    const prepared = this.prepared();
    return Boolean(
      prepared &&
      this.earlier() &&
      !prepared.pendingSteer &&
      prepared.ownsActions &&
      ((prepared.actions?.reactionMessageId && options.onReact) ||
        hasMessageActionButtons(prepared.actions, options)) &&
      !isTurnBlock,
    );
  });
  protected readonly bubbleReactions = computed(
    () => !this.frame().rowReactions || (this.earlier() && !this.showActions()),
  );
  protected readonly reactionsId = computed(() => {
    const { rowReactions, options } = this.frame();
    const id = this.prepared()?.actions?.reactionMessageId;
    return rowReactions && messageReactions(id, options).length > 0 ? id : undefined;
  });
  protected readonly timestamp = computed(
    () => this.prepared()?.source.normalizedMessage.timestamp ?? this.frame().group.timestamp,
  );
  protected readonly steering = computed(
    () => this.earlier() && Boolean(this.prepared()?.steering),
  );
  protected readonly pendingSteer = computed(() =>
    this.earlier() ? this.prepared()?.pendingSteer : undefined,
  );
}
