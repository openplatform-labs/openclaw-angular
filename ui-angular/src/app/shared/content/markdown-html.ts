import { computed, Directive, inject, input } from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import DOMPurify from "dompurify";
import { handleMarkdownCodeBlockClick, highlightJsonHtml } from "./markdown-code-blocks";

/**
 * Shows markdown source, from ui/src/components/solid/markdown-html.tsx. The directives in this
 * file are the only places that may bypass Angular's sanitizer: they accept source, never HTML,
 * and DOMPurify has cleaned what they insert.
 */
@Directive({
  selector: "[appMarkdown]",
  host: { "[innerHTML]": "html()", "(click)": "handleClick($event)" },
})
export class MarkdownHtml {
  readonly #sanitizer = inject(DomSanitizer);
  readonly source = input.required<string>({ alias: "appMarkdown" });
  readonly options = input<MarkdownRenderOptions>({}, { alias: "appMarkdownOptions" });

  /** Changes once more when the code highlighter has loaded. */
  protected readonly html = computed(() =>
    this.#sanitizer.bypassSecurityTrustHtml(toSanitizedMarkdownHtml(this.source(), this.options())),
  );

  protected handleClick(event: Event): void {
    if (event.target instanceof Element && event.target.closest(".code-block-wrapper button")) {
      event.stopPropagation();
      handleMarkdownCodeBlockClick(event);
    }
  }
}

/** Shows a value as highlighted JSON, from ui/src/components/solid/highlighted-json.tsx. */
@Directive({ selector: "pre[appHighlightedJson]", host: { "[innerHTML]": "html()" } })
export class HighlightedJson {
  readonly #sanitizer = inject(DomSanitizer);
  readonly value = input.required<unknown>({ alias: "appHighlightedJson" });

  protected readonly html = computed(() =>
    this.#sanitizer.bypassSecurityTrustHtml(
      DOMPurify.sanitize(highlightJsonHtml(JSON.stringify(this.value(), null, 2)), {
        ALLOWED_TAGS: ["span"],
        ALLOWED_ATTR: ["class"],
      }),
    ),
  );
}
