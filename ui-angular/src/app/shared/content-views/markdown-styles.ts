import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";

/**
 * The styles of rendered markdown, for a view that inserts it itself, such as the transcript with
 * createMarkdownRef(). Place one in the view; the styles apply to `.chat-text` (a message) and
 * `.sidebar-markdown` (a document) in the whole page. MarkdownView brings them along.
 */
@Component({
  selector: "app-markdown-styles",
  template: "",
  // In the order in which the source loads these rules, because many have the same specificity.
  styleUrls: [
    "./styles/markdown-base.css",
    "./styles/markdown-code.css",
    "./styles/markdown-tables.css",
    "./styles/markdown-text.css",
    "./styles/markdown-document.css",
  ],
  // The sanitizer keeps no scope attribute, so the rules have to reach plain class names.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarkdownStyles {}
