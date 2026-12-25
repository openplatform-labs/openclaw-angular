import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { templateDocumentLink } from "../../pages/templates/catalog/template-document";
import { flag } from "../carbon/carbon-element";
import { MarkdownView } from "./markdown-view";

const CHUNK_LINES = 64;

/**
 * extractMarkdownBody() of packages/markdown-core/src/frontmatter.ts, which cannot be imported: that
 * module also parses the block and needs the package "yaml".
 */
function markdownBody(content: string): string {
  const text = content.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
  const opening = /^---[^\S\n]*\n/u.exec(text);
  const rest = opening ? text.slice(opening[0].length) : "";
  const closing = opening && /(?:^|\n)---[^\S\n]*(?:\n|(?![\s\S]))/u.exec(rest);
  return closing ? rest.slice(closing.index + closing[0].length) : text;
}

/**
 * The content of a file: formatted when it is markdown, otherwise its text in blocks, so that the
 * browser can leave out those that are not in view. Images on other hosts stay unloaded, because
 * the author of a file could otherwise see who reads it.
 */
@Component({
  selector: "app-file-preview-document",
  imports: [MarkdownView],
  template: `
    @if (message(); as message) {
      <p role="status">{{ message }}</p>
    } @else if (formatted()) {
      <app-markdown-view
        class="markdown"
        variant="document"
        [source]="body()"
        [options]="options()"
        (click)="follow($event)"
      />
    } @else {
      <div class="code-content" [attr.data-wrap]="wrap()">
        @for (chunk of chunks(); track $index) {
          <pre class="code-chunk">{{ chunk }}</pre>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    p {
      margin: 0;
    }

    .code-content {
      min-width: 0;
      overflow-x: auto;
    }

    .code-chunk {
      min-width: 0;
      margin: 0;
      color: var(--text);
      font-family: var(--mono);
      font-size: 13px;
      line-height: 1.7;
      tab-size: 2;
      content-visibility: auto;
      contain-intrinsic-block-size: auto 1414px;
    }

    [data-wrap="always"] > .code-chunk {
      white-space: pre-wrap;
      word-break: break-word;
    }

    @media (max-width: 768px),
      (max-width: 932px) and (max-height: 500px) and (orientation: landscape) {
      [data-wrap="small-screens"] > .code-chunk {
        white-space: pre-wrap;
        word-break: break-word;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilePreviewDocument {
  readonly path = input.required<string>();
  readonly content = input.required<string>();
  /** Shown instead of the content, for example that the file is too large. */
  readonly message = input<string>();
  /** False shows the text of markdown files too. */
  readonly markdown = input(true, { transform: flag });
  readonly wrap = input<"always" | "small-screens" | "never">("always");
  /** Keeps links to other files. They are only useful with `fileLink`. */
  readonly relativeLinks = input(false, { transform: flag });
  /** The path that a relative link names, seen from this file. */
  readonly fileLink = output<string>();

  protected readonly formatted = computed(() => this.markdown() && /\.md$/iu.test(this.path()));
  protected readonly body = computed(() => markdownBody(this.content()));
  protected readonly chunks = computed(() => {
    const lines = this.content().split("\n");
    return Array.from({ length: Math.ceil(lines.length / CHUNK_LINES) }, (_, index) =>
      lines.slice(index * CHUNK_LINES, (index + 1) * CHUNK_LINES).join("\n"),
    );
  });
  protected readonly options = computed((): MarkdownRenderOptions => ({
    remoteImages: false,
    codeBlockChrome: "none",
    fileLinks: false,
    relativeLinks: this.relativeLinks(),
  }));

  protected follow(event: MouseEvent): void {
    const path = this.relativeLinks() ? templateDocumentLink(event, this.path()) : null;
    if (path !== null) {
      this.fileLink.emit(path);
    }
  }
}
