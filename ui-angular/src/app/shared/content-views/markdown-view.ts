import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from "@angular/core";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { openInlineChatImage } from "@ui/pages/chat/components/chat-image-lightbox.ts";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import { markdownBlocksRef } from "../content/markdown-blocks-ref";
import { MarkdownHtml } from "../content/markdown-html";
import { handleMarkdownTableInteraction } from "../content/markdown-tables";
import { MarkdownStyles } from "./markdown-styles";

/**
 * Shows markdown with its code blocks, tables, diagrams and links:
 *
 *     <app-markdown-view [source]="text()" [options]="{ tableInteractions: 'enabled' }" />
 *
 * `options` decides what the renderer adds, for example copy buttons or the JSON tree. Unsafe HTML
 * never reaches the page: the text goes through MarkdownHtml, the one place that inserts it. For
 * text that still arrives, use createMarkdownRef() with MarkdownStyles.
 */
@Component({
  selector: "app-markdown-view",
  imports: [MarkdownHtml, MarkdownStyles],
  template: `
    <app-markdown-styles />
    <div
      #content
      [class]="variant() === 'document' ? 'sidebar-markdown' : 'chat-text'"
      [attr.dir]="dir() ?? null"
      [appMarkdown]="source()"
      [appMarkdownOptions]="renderOptions()"
      (click)="handleClick($event)"
    ></div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .chat-text {
      font-size: var(--chat-text-size);
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarkdownView {
  readonly source = input.required<string>();
  readonly variant = input<"message" | "document">("message");
  readonly options = input<MarkdownRenderOptions>({});
  readonly dir = input<"ltr" | "rtl" | "auto">();
  /** False while the text is kept but not on screen. Tables, code and diagrams rest then. */
  readonly presented = input<PresentationValue>(true);
  /** Change it when the links to files have to be checked again. */
  readonly fileLinkScope = input<string>();

  /** Links to files that are new in the text, for example to mark those that do not exist. */
  readonly fileLinks = output<HTMLElement[]>();
  /** A picture was clicked. Needs the option `interactiveImages`. */
  readonly imageOpen = output<ImageLightboxItem>();

  protected readonly renderOptions = computed<MarkdownRenderOptions>(() => ({
    mode: this.variant(),
    ...this.options(),
  }));
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");

  constructor() {
    const enhance = markdownBlocksRef(
      this.presented,
      (links) => this.fileLinks.emit(links),
      this.fileLinkScope,
    );
    afterNextRender(() => enhance(this.content().nativeElement));
  }

  protected handleClick(event: Event): void {
    handleMarkdownTableInteraction(event);
    openInlineChatImage(event, (item) => this.imageOpen.emit(item));
  }
}
