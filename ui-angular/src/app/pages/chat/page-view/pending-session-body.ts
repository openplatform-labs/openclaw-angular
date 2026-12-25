import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { beginNativeWindowDragFromTopInset } from "@ui/app/native-window-drag.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { parseMarkdownJson } from "@ui/components/markdown-json.ts";
import { resolveMessageDisplayMarkdown } from "@ui/lib/chat/message-display.ts";
import { normalizeMessage } from "@ui/lib/chat/message-normalizer.ts";
import { resolveMessageSender } from "@ui/lib/chat/sender-label.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { participantPalette } from "@ui/lib/reactive/participant-palette.ts";
import { resolveChatDefaultAvatarPlacement } from "@ui/pages/chat/components/chat-author-avatar.ts";
import { hasUserFileAttachments } from "@ui/pages/chat/components/chat-message-attachments.ts";
import { projectMessageMedia } from "@ui/pages/chat/components/chat-message-media-projection.ts";
import { MessageImages } from "../../../chat/media/attachments";
import { AssistantAttachments } from "../../../chat/media/attachments/message-attachments";
import { ChatAuthorAvatar, ChatAvatar, MessageMarkdown } from "../../../chat/messages/bubble";
import { useMessageStyles } from "../../../chat/messages/bubble/message-styles";
import { ChatWorkingIndicator } from "../../../chat/messages/notices";
import { SessionBackgroundTarget } from "../../../shared/session-view/background/session-background-layout";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { PendingSessionView } from "../route-page";

type PendingMessage = NonNullable<PendingSessionView["message"]>;

const TEXT_OPTIONS = { role: "user", isStreaming: false };
const MARKDOWN_OPTIONS = { codeBlockChrome: "none", codeBlockInteraction: "wrap" } as const;

/** The first message as the transcript will show it, so that nothing moves when the pane comes. */
@Component({
  selector: "app-pending-session-message",
  imports: [AssistantAttachments, ChatAuthorAvatar, ChatAvatar, MessageImages, MessageMarkdown],
  template: `
    @let shown = media();
    <div
      class="chat-group user chat-group--with-footer"
      [style]="palette()"
      [attr.data-chat-row-key]="messageKey()"
    >
      @if (avatarPlacement() === "gutter") {
        @if (sender(); as sender) {
          <app-chat-avatar role="user" [sender]="sender" />
        }
      }
      <div class="chat-group-messages">
        <div
          class="chat-bubble"
          [class.chat-bubble--with-images]="shown.images.length > 0 || hasFiles()"
          [class.chat-bubble--with-files]="hasFiles()"
          [attr.data-message-id]="messageKey()"
          [attr.data-message-text]="markdown() || null"
        >
          <app-message-images [images]="shown.images" [options]="imageOptions()" />
          <app-assistant-attachments
            [attachments]="shown.attachments"
            [options]="imageOptions()"
            [inlinePlayback]="false"
          />
          @if (markdown()) {
            <app-message-markdown
              [markdown]="markdown()"
              [json]="json()"
              [messageKey]="messageKey()"
              [options]="textOptions"
              [markdownOptions]="markdownOptions"
            />
          }
        </div>
      </div>
      <div class="chat-group-footer">
        @if (avatarPlacement() === "footer") {
          @if (sender(); as sender) {
            <div class="chat-group-footer__meta"><app-chat-author-avatar [sender]="sender" /></div>
          }
        }
      </div>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingSessionMessage {
  readonly message = input.required<PendingMessage>();
  readonly messageKey = input.required<string>();
  readonly avatarPlacement = input.required<"footer" | "gutter">();
  readonly openImage = input.required<(item: ImageLightboxItem) => void>();

  protected readonly textOptions = TEXT_OPTIONS;
  protected readonly markdownOptions = MARKDOWN_OPTIONS;
  protected readonly palette = computed(() => participantPalette.read()?.style(null));
  private readonly normalized = computed(() => normalizeMessage(this.message()));
  protected readonly sender = computed(() => this.normalized().sender);
  protected readonly media = computed(() =>
    projectMessageMedia(this.message(), this.normalized().content),
  );
  protected readonly hasFiles = computed(() => hasUserFileAttachments(this.media().attachments));
  protected readonly markdown = computed(() =>
    resolveMessageDisplayMarkdown(this.message(), this.normalized()),
  );
  protected readonly json = computed(() => parseMarkdownJson(this.markdown()));
  protected readonly imageOptions = computed(() => ({ onOpenImage: this.openImage() }));
}

/** The transcript of a session that is being created, or whose creation failed. */
@Component({
  selector: "app-pending-session-body",
  imports: [
    Button,
    ChatWorkingIndicator,
    InlineAlert,
    PendingSessionMessage,
    SessionBackgroundTarget,
  ],
  template: `
    @let shown = view();
    <div class="sr-only" role="status" aria-live="polite">{{ announcement() }}</div>
    <div
      appSessionBackgroundTarget="scroll"
      class="chat-thread chat-thread--annotations"
      [class.chat-thread--direct]="avatarPlacement() === 'footer'"
      [attr.inert]="shown.submitting && !shown.message ? '' : null"
      [attr.aria-busy]="shown.submitting"
      (mousedown)="dragWindow($event)"
    >
      @if (shown.error; as error) {
        <app-inline-alert tone="danger" class="pending-session__error">
          {{ errorText() }}
          @if (error.action; as action) {
            <button
              data-alert-action
              appButton
              type="button"
              kind="tertiary"
              [disabled]="action.disabled"
              (click)="action.run()"
            >
              {{ action.label }}
            </button>
          }
        </app-inline-alert>
      }
      <div class="chat-thread-inner">
        @if (shown.message; as message) {
          <app-pending-session-message
            [message]="message"
            [messageKey]="messageKey()"
            [avatarPlacement]="avatarPlacement()"
            [openImage]="openImage()"
          />
        }
        @if (shown.message || !shown.close) {
          <div class="chat-group assistant chat-group--working">
            <div class="chat-group-messages">
              @if (shown.completion) {
                <app-inline-alert tone="info" role="status">{{
                  shown.completion
                }}</app-inline-alert>
              } @else {
                <app-chat-working-indicator [part]="indicator()" [options]="indicatorOptions()" />
              }
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styleUrl: "../../../chat/transcript/view/styles/thread.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingSessionBody {
  readonly view = input.required<PendingSessionView>();
  readonly messageKey = input.required<string>();
  readonly startedAt = input.required<number>();
  readonly openImage = input.required<(item: ImageLightboxItem) => void>();

  protected readonly dragWindow = beginNativeWindowDragFromTopInset;
  protected readonly avatarPlacement = computed(() => {
    const { message, userId } = this.view();
    return resolveChatDefaultAvatarPlacement(
      true,
      message && resolveMessageSender(message["__openclaw"]) ? userId : null,
    );
  });
  protected readonly announcement = computed(() => {
    const { message, completion, statusLabel } = this.view();
    return message ? (completion ?? statusLabel) : "";
  });
  /** Without credentials that an error of the Gateway may quote. */
  protected readonly errorText = computed(() => {
    const { error } = this.view();
    return error ? formatUiError(error.message) : "";
  });
  protected readonly indicator = computed(() => ({
    kind: "reading-indicator" as const,
    key: this.messageKey(),
    startedAt: this.view().message?.timestamp ?? this.startedAt(),
  }));
  protected readonly indicatorOptions = computed(() => ({ startupLabel: this.view().statusLabel }));

  constructor() {
    useMessageStyles();
  }
}
