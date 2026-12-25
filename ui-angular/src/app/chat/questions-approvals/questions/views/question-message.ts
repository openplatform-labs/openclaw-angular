import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { MarkdownHtml } from "../../../../shared/content/markdown-html";

/** Text of an agent beside a question. It loads no pictures and links to no local file. */
@Component({
  selector: "app-question-message",
  imports: [MarkdownHtml],
  template: `
    @if (message(); as text) {
      <div
        #content
        class="chat-question-message"
        dir="auto"
        [class.chat-question-panel__prompt]="prompt()"
        [appMarkdown]="text"
        [appMarkdownOptions]="options"
      ></div>
    }
  `,
  styleUrl: "./styles/question-message.css",
  // The rendered markdown carries no scope attribute.
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionMessage {
  readonly message = input<string>();
  /** The question itself, in bold. */
  readonly prompt = input(false, { transform: booleanAttribute });

  readonly content = viewChild<ElementRef<HTMLElement>>("content");
  protected readonly options: MarkdownRenderOptions = {
    codeBlockChrome: "none",
    remoteImages: false,
    relativeLinks: false,
  };
}
