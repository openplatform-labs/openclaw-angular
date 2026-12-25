import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { MarkdownView } from "../../../shared/content-views/markdown-view";

const OPTIONS: MarkdownRenderOptions = { codeBlockChrome: "none" };

/** A markdown file on a sheet of paper. Loaded when a preview opens, because markdown is large. */
@Component({
  selector: "app-agent-file-reader",
  imports: [MarkdownView],
  template: `<app-markdown-view variant="document" [source]="markdown()" [options]="options" />`,
  styleUrl: "./agent-file-reader.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "md-preview-dialog__reader", role: "article" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentFileReader {
  readonly markdown = input.required<string>();
  protected readonly options = OPTIONS;
}
