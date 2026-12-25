import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import type { ChatReplyTarget } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { persistedMessageEntryId } from "@ui/pages/chat/chat-thread-items.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { resolveMessageReplyLine } from "@ui/pages/chat/components/chat-reply-attribution.ts";
import { createReplyPreviewResolver } from "@ui/pages/chat/components/chat-reply-preview.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { IconButton } from "../../../../shared/ui/icon-button";
import { iconFor } from "../../../../shared/ui/icons";
import { ChatAuthorAvatar } from "../../../messages/bubble/chat-author-avatar";
import { ComposerContextStripStyles } from "../../../questions-approvals";

registerEnglishCatalog(registerChatComposerEnglish);
registerChatMessageMetadataEnglish();

const SHOWN_LENGTH = 120;

/** Where the message that is answered, and the picture of its author, come from. */
export type ReplyPreviewSource = Pick<
  ChatComposerProps,
  "messages" | "userId" | "mediaReadAllowed"
> &
  Parameters<typeof createReplyPreviewResolver>[1];

/**
 * The message that the text in the composer answers.
 *
 *     <app-composer-reply-preview [composer]="props()" [target]="target" (clearReply)="…" />
 *
 * Port of ui/src/pages/chat/components/chat-composer-reply-preview.tsx.
 */
@Component({
  selector: "app-composer-reply-preview",
  imports: [ChatAuthorAvatar, ComposerContextStripStyles, IconButton, IconDirective, TranslatePipe],
  template: `
    <app-composer-context-strip-styles />
    @let reply = line();
    <div class="chat-reply-preview composer-context-strip">
      <span class="chat-reply-preview__label composer-context-strip__label">
        <span class="chat-reply-preview__icon composer-context-strip__icon">
          <svg [appIcon]="icons.message"></svg>
        </span>
        <span class="composer-context-strip__label-text">{{
          "chat.messages.replyingToLabel" | t
        }}</span>
        <span class="chat-reply-attribution__person">
          @if (reply.state === "named") {
            <app-chat-author-avatar
              [hideTooltip]="true"
              [sender]="reply.sender"
              [agentAvatar]="reply.agentAvatar"
              [mediaReadAllowed]="composer().mediaReadAllowed"
            />
          }
          <span class="chat-reply-attribution__name">{{
            reply.state === "named" ? reply.name : ("chat.messages.message" | t)
          }}</span>
        </span>
      </span>
      <span class="chat-reply-preview__text composer-context-strip__text">{{ text() }}</span>
      <button
        appIconButton
        class="chat-reply-preview__dismiss composer-context-strip__dismiss"
        [size]="28"
        [icon]="icons.x"
        [label]="'chat.composer.cancelReply' | t"
        [tooltip]="false"
        (click)="clearReply.emit()"
      ></button>
    </div>
  `,
  styleUrl: "./styles/reply-person.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerReplyPreview {
  readonly composer = input.required<ReplyPreviewSource>();
  readonly target = input.required<ChatReplyTarget>();
  readonly clearReply = output();

  protected readonly icons = { message: iconFor("messageSquare"), x: iconFor("x") };
  protected readonly text = computed(() => {
    const { text } = this.target();
    return truncateUtf16Safe(text, SHOWN_LENGTH) + (text.length > SHOWN_LENGTH ? "..." : "");
  });
  protected readonly line = computed(() => {
    const composer = this.composer();
    const { sourceMessageId } = this.target();
    const senderLabel = this.target().senderLabel ?? "";
    const id = sourceMessageId ?? "";
    const message = composer.messages.findLast((entry) => persistedMessageEntryId(entry) === id);
    return resolveMessageReplyLine(
      {
        role: "user",
        content: [],
        timestamp: 0,
        replyTarget: { kind: "id", id },
        replyPreview: { text: "", senderLabel },
      },
      createReplyPreviewResolver(
        new Map(message ? [[id, { message, messageId: id, senderLabel }]] : []),
        composer,
      ),
      composer.userId,
      false,
    );
  });
}
