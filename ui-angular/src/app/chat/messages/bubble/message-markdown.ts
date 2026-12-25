import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  signal,
  viewChild,
} from "@angular/core";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import type { MarkdownJson } from "@ui/components/markdown-json.ts";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { partitionMarkdownHtml, toSanitizedJsonHtml } from "@ui/components/markdown.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { detectTextDirection } from "@ui/lib/text-direction.ts";
import {
  prepareMessageMarkdown,
  type MessageTextOptions,
} from "@ui/pages/chat/components/chat-message-text-preparation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { loadStreamingMarkdown } from "../../../shared/content/markdown-live-loader";
import { injectPresented } from "../../tools/cards/presented";
import {
  messageOverflowRef,
  shouldCollapseUserMessage,
} from "../../transcript/view/message-overflow";
import { DisclosureToggle } from "./disclosure-toggle";
import { MarkdownText, type MarkdownMedia } from "./markdown-text";
import { useMessageStyles } from "./message-styles";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

type LiveMarkdown = NonNullable<ReturnType<typeof loadStreamingMarkdown.peek>>;

/**
 * The text of a message. It is written as it streams in, a long message of a person is cut until
 * the reader opens it, and a reply whose full text cannot be loaded says so. With `json` it shows
 * formatted JSON instead of Markdown.
 */
@Component({
  selector: "app-message-markdown",
  imports: [DisclosureToggle, MarkdownText, TranslatePipe],
  template: `
    <!-- One tree for both, so that the text keeps its nodes and with them the selection. -->
    <div [class.chat-message-disclosure]="collapsible()" [class.is-expanded]="expanded()">
      <div #frame [class.chat-message-disclosure__content]="collapsible()">
        <div
          #text
          class="chat-text"
          [attr.dir]="direction()"
          [appMarkdownText]="content()"
          [media]="media()"
          [openImageAt]="openImageAt()"
          [fetchLinkFavicon]="options().fetchLinkFavicon"
        ></div>
      </div>
      @if (collapsible()) {
        <button
          #toggle
          appDisclosureToggle
          hidden
          [expanded]="expanded()"
          (click)="toggleExpanded()"
        ></button>
      }
    </div>
    @if (retry(); as retry) {
      <div class="chat-message-load-error">
        {{ "chat.messages.fullContentLoadExhausted" | t }}
        <button type="button" class="chat-message-load-error__retry" (click)="retry()">
          {{ "common.retry" | t }}
        </button>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageMarkdown {
  readonly markdown = input.required<string>();
  readonly messageKey = input.required<string>();
  readonly options = input.required<MessageTextOptions>();
  readonly markdownOptions = input.required<MarkdownRenderOptions>();
  readonly media = input<MarkdownMedia>();
  readonly json = input<MarkdownJson | null>();
  readonly openImageAt = input<(item: ImageLightboxItem, index: number) => void>();

  private readonly presented = injectPresented();
  private readonly live = signal<LiveMarkdown | undefined>(loadStreamingMarkdown.peek());
  private readonly prepared = computed(() => {
    const options = this.options();
    const live = this.live();
    return this.json()
      ? undefined
      : prepareMessageMarkdown(
          this.markdown(),
          this.messageKey(),
          options,
          this.markdownOptions(),
          live?.toStreamingMarkdownDomParts,
          options.isStreaming && !live,
        );
  });
  protected readonly content = computed(() => {
    const json = this.json();
    return (
      this.prepared() ?? {
        messageKey: this.messageKey(),
        source: json?.text ?? "",
        parts: json
          ? partitionMarkdownHtml(toSanitizedJsonHtml(json, this.markdownOptions()))
          : (["", ""] as const),
      }
    );
  });
  protected readonly direction = computed(() => {
    const prepared = this.prepared();
    return prepared ? detectTextDirection(this.media()?.text ?? prepared.source) : null;
  });
  protected readonly retry = computed(() =>
    this.prepared()?.recoverFullMessage
      ? this.options().assistantMessageDisclosure?.onRetryFullMessage
      : undefined,
  );

  protected readonly collapsible = computed(() => {
    const options = this.options();
    return Boolean(
      options.onToggleUserMessageExpanded &&
      (options.isForwarded
        ? !options.isStreaming
        : options.role === "user" &&
          shouldCollapseUserMessage(this.json()?.text ?? this.markdown())),
    );
  });
  private readonly disclosureId = computed(
    () => `${this.options().isForwarded ? "forwarded" : "user"}-message:${this.messageKey()}`,
  );
  protected readonly expanded = computed(
    () =>
      this.collapsible() && (this.options().isUserMessageExpanded?.(this.disclosureId()) ?? false),
  );
  private readonly frame = viewChild.required<ElementRef<HTMLElement>>("frame");
  private readonly text = viewChild.required<ElementRef<HTMLElement>>("text");
  private readonly toggle = viewChild<unknown, ElementRef<HTMLElement>>("toggle", {
    read: ElementRef,
  });

  constructor() {
    useMessageStyles();
    const measure = messageOverflowRef({
      expanded: this.expanded,
      presented: this.presented,
      toggle: () => this.toggle()?.nativeElement,
      text: () => this.text().nativeElement,
    });
    effect(() => measure(this.collapsible() ? this.frame().nativeElement : undefined));
    effect(() => {
      if (!this.live() && this.options().isStreaming) {
        // Without the renderer the text still appears, formatted as a whole each time.
        loadStreamingMarkdown().then(
          (live) => this.live.set(live),
          () => undefined,
        );
      }
    });
  }

  protected toggleExpanded(): void {
    this.options().onToggleUserMessageExpanded?.(this.disclosureId());
  }
}
