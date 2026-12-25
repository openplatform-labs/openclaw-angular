import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  registerMessageActionElements,
  type MessageActionElements,
} from "@ui/pages/chat/components/chat-message-action-elements.ts";
import type {
  MessageActionDetails,
  MessageReplyTarget,
} from "@ui/pages/chat/components/chat-message-markdown.types.ts";
import {
  hasActionRowReactionPicker,
  ownReactionEmoji,
} from "@ui/pages/chat/components/chat-message-reaction-model.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CopyButton } from "../../../shared/ui/copy-button";
import { ReadAloud } from "../../media/players/read-aloud";
import type { MessageActionOptions } from "../../transcript/engine/message-markdown-model";
import { MessageActionButton } from "./message-action-button";
import { MessagePluginActions } from "./message-plugin-actions";
import { MessageReactionPicker, type MessageReactionChoice } from "./message-reaction-picker";
import { useMessageStyles } from "./message-styles";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

/** Quotes a message in the composer. */
@Component({
  selector: "app-reply-button",
  imports: [MessageActionButton, TranslatePipe],
  template: `
    <button
      appMessageActionButton
      class="chat-reply-btn"
      icon="messageSquare"
      [label]="'chat.messages.replyToMessage' | t"
      [tooltip]="'chat.messages.reply' | t"
      (click)="reply.emit(target())"
    ></button>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReplyButton {
  readonly target = input.required<MessageReplyTarget>();
  readonly reply = output<MessageReplyTarget>();
}

/** Reply, copy, read aloud, react and the actions of plugins, for one message. */
@Component({
  selector: "app-message-actions",
  imports: [CopyButton, MessagePluginActions, MessageReactionPicker, ReadAloud, ReplyButton],
  template: `
    @if (details(); as details) {
      @if (details.replyTarget && options().onReply) {
        <app-reply-button [target]="details.replyTarget" (reply)="options().onReply?.($event)" />
      }
      @if (details.markdown) {
        <app-copy-button #copy bare class="chat-footer-btn" [text]="details.markdown" />
      }
      @if (details.readAloudText) {
        <app-read-aloud
          [sessionKey]="options().sessionKey"
          [text]="details.readAloudText"
          [buttonRef]="readAloudRef"
        />
      }
      @if (picker(); as picker) {
        <openclaw-message-reaction-picker
          class="chat-reaction-action"
          [placement]="options().reactionPlacement ?? 'bottom-start'"
          [activeEmoji]="picker.own"
          (picked)="react(picker.messageId, $event)"
        />
      }
      @if (options().sessionKey && details.pluginMessageId) {
        @for (messageId of [details.pluginMessageId]; track messageId) {
          <app-message-plugin-actions
            [sessionKey]="options().sessionKey ?? ''"
            [agentId]="options().agentId"
            [messageId]="messageId"
          />
        }
      }
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageActions {
  readonly details = input.required<MessageActionDetails | null | undefined>();
  readonly options = input.required<MessageActionOptions>();
  /** The row of these actions. Shortcuts find the buttons of `messageKey` through it. */
  readonly actionOwner = input<HTMLElement>();
  readonly messageKey = input<string>();

  private readonly copy = viewChild<unknown, ElementRef<HTMLElement>>("copy", { read: ElementRef });
  private readAloud: HTMLButtonElement | undefined;
  protected readonly readAloudRef = (button: HTMLButtonElement): void => {
    this.readAloud = button;
  };
  protected readonly picker = computed(() => {
    const options = this.options();
    const messageId = this.details()?.reactionMessageId;
    return hasActionRowReactionPicker(messageId, options)
      ? {
          messageId,
          own: ownReactionEmoji(options.messageReactions?.get(messageId), options.userId),
        }
      : undefined;
  });

  constructor() {
    useMessageStyles();
    const destroyRef = inject(DestroyRef);
    const read = (): MessageActionElements => ({
      copy: this.copy()?.nativeElement.querySelector("button") ?? undefined,
      readAloud: this.readAloud,
    });
    // Read when a shortcut asks for them: the buttons come and go with the message.
    const elements: MessageActionElements = {
      get copy() {
        return read().copy;
      },
      get readAloud() {
        return read().readAloud;
      },
    };
    afterNextRender(() => {
      const owner = this.actionOwner();
      if (owner) {
        destroyRef.onDestroy(
          registerMessageActionElements(owner, () => this.messageKey(), elements),
        );
      }
    });
  }

  protected react(messageId: string, { emoji, remove }: MessageReactionChoice): void {
    this.options().onReact?.(messageId, emoji, remove);
  }
}
