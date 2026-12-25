import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  type OnInit,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import {
  MARKDOWN_PARSE_LIMIT,
  normalizeMarkdownRenderOptions,
} from "@ui/components/markdown-render-options.ts";
import {
  normalizeMarkdownInput,
  parseMarkdownTokens,
  renderSanitizedMarkdown,
  toSanitizedMarkdownHtml,
} from "@ui/components/markdown.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { resolveMessageDisplayMarkdown } from "@ui/lib/chat/message-display.ts";
import { normalizeMessage } from "@ui/lib/chat/message-normalizer.ts";
import { markdownContentHtml } from "@ui/lib/markdown-content.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createMarkdownRef } from "../../../shared/content/markdown-dom-ref";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import { ChatAuthorAvatar } from "../../messages/bubble/chat-author-avatar";
import type { PositionRailAssistant } from "./chat-position-rail";
import type { PositionMarker, PositionRail, PositionRailView } from "./position-rail";

registerEnglishCatalog(registerChatComposerEnglish);

const PREVIEW_CHARACTERS = 140;

/** The start of a text. A name that only looks like a colour in the cut text stays a name. */
function toSanitizedMarkdownPreview(markdown: string, limit: number): string {
  const prefix = truncateUtf16Safe(markdown.trim(), limit);
  const options = { codeBlockChrome: "none" } as const;
  if (prefix === markdown || (!prefix.includes("#") && !prefix.includes("&"))) {
    return toSanitizedMarkdownHtml(prefix, options);
  }
  const source = normalizeMarkdownInput(markdown);
  const env = normalizeMarkdownRenderOptions(options);
  const full = { ...env };
  if (source.length <= MARKDOWN_PARSE_LIMIT) {
    try {
      const blocks = parseMarkdownTokens(source, full);
      if (full.hexPalette) {
        env.hexPalette = (color) =>
          blocks.some((block) =>
            block.children?.some((token) => token.type === "hex_color" && token.content === color),
          );
      }
    } catch {
      env.hexPalette = false;
    }
  }
  env.hexPalette ??= false;
  return markdownContentHtml(renderSanitizedMarkdown(normalizeMarkdownInput(prefix), env));
}

/**
 * The start of a message beside its marker. The rail loads it with the first marker that is pointed
 * at or focused. Assistive technology gets the same text as the description of the marker.
 *
 * Port of ui/src/pages/chat/components/chat-position-rail-preview.tsx.
 */
@Component({
  selector: "app-chat-position-rail-preview",
  imports: [AgentIdentityAvatar, ChatAuthorAvatar, TranslatePipe],
  template: `
    <div #preview class="chat-position-rail__preview" aria-hidden="true">
      <div class="chat-position-rail__preview-header">
        @if (marker().role === "assistant" && assistant(); as agent) {
          <span class="chat-author-avatar" role="img" [attr.aria-label]="markerLabel()">
            <openclaw-agent-identity-avatar [agent]="agent" />
          </span>
        } @else {
          <app-chat-author-avatar [sender]="sender()" />
        }
        <span #label class="chat-position-rail__preview-label">{{ author() }}</span>
      </div>
      <div #copy class="chat-position-rail__preview-copy" inert>
        <div #text [hidden]="!html()"></div>
        @if (!html()) {
          {{ "chat.attachments.previewUnavailable" | t }}
        }
      </div>
    </div>
  `,
  // The picture of the assistant has the frame of an author's picture around it.
  styleUrl: "../../messages/bubble/styles/author-avatar.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPositionRailPreview implements OnInit, AfterViewInit {
  readonly marker = input.required<PositionMarker>();
  readonly markerLabel = input.required<string>();
  readonly rail = input.required<PositionRail>();
  readonly assistant = input<PositionRailAssistant>();
  readonly resolveLiveMessage = input<PositionRailView["resolveLiveMessage"]>();

  private readonly source = computed(() => {
    const { message } = this.marker();
    return this.resolveLiveMessage()?.(message) ?? message;
  });
  private readonly message = computed(() => normalizeMessage(this.source()));
  protected readonly sender = computed(() => {
    const { role, sender } = this.message();
    return role === "user" ? sender : undefined;
  });
  protected readonly author = computed(
    () => (this.sender() ? this.message().senderLabel : null) ?? this.markerLabel(),
  );
  protected readonly html = computed(() =>
    toSanitizedMarkdownPreview(
      resolveMessageDisplayMarkdown(this.source(), this.message()),
      PREVIEW_CHARACTERS,
    ),
  );

  private readonly preview = viewChild.required<ElementRef<HTMLElement>>("preview");
  private readonly label = viewChild.required<ElementRef<HTMLElement>>("label");
  private readonly copy = viewChild.required<ElementRef<HTMLElement>>("copy");
  private readonly text = viewChild.required<ElementRef<HTMLElement>>("text");
  private readonly destroyRef = inject(DestroyRef);
  private readonly markdown = createMarkdownRef(() => ({ content: this.html() }));

  ngOnInit(): void {
    const { dismissPreview } = this.rail();
    this.destroyRef.onDestroy(listen(window, "keydown", dismissPreview));
  }

  ngAfterViewInit(): void {
    this.markdown(this.text().nativeElement);
    const rail = this.rail();
    const preview = this.preview().nativeElement;
    rail.bindPreview((marker, center, height) => {
      if (!marker) {
        return;
      }
      const read = (element: ElementRef<HTMLElement>) =>
        element.nativeElement.textContent?.trim() ?? "";
      const hint = t("chat.thread.positionMarkerHint");
      const description = `${read(this.label())} ${read(this.copy())}. ${hint}`;
      if (marker.getAttribute("aria-description") !== description) {
        marker.setAttribute("aria-description", description);
      }
      preview.style.setProperty("--chat-position-preview", `${center}px`);
      preview.style.visibility = center < 0 || center > height ? "hidden" : "";
    });
    this.destroyRef.onDestroy(() => rail.bindPreview());
  }
}
