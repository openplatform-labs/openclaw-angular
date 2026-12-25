import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { HighlightedJson } from "../content/markdown-html";
import { MarkdownStyles } from "./markdown-styles";
import { MarkdownView } from "./markdown-view";

/** Longer than any run of backticks in the text, so that no text can close the block. */
function fence(text: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/gu)].map(([run]) => run.length));
  return "`".repeat(longest + 1);
}

/**
 * A value as JSON. Plain it is highlighted text for a small amount of data. With `interactive` it
 * is a tree that folds, with the raw text and a copy button, as in a message:
 *
 *     <app-json-view [value]="event.payload" />
 *     <app-json-view interactive [value]="result" />
 */
@Component({
  selector: "app-json-view",
  imports: [HighlightedJson, MarkdownStyles, MarkdownView],
  template: `
    @if (interactive()) {
      <app-markdown-view [source]="block()" [options]="{ codeBlockInteraction: 'interactive' }" />
    } @else {
      <app-markdown-styles />
      <pre
        class="code-block"
        tabindex="0"
        [attr.role]="label() ? 'group' : null"
        [attr.aria-label]="label()"
        [appHighlightedJson]="value()"
      ></pre>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    pre {
      margin: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JsonView {
  readonly value = input.required<unknown>();
  readonly interactive = input(false, { transform: flag });
  /** Names the plain text for screen readers, because it takes the focus to be scrolled. */
  readonly label = input<string>();

  protected readonly block = computed(() => {
    const text = JSON.stringify(this.value(), null, 2) ?? "";
    return `${fence(text)}json\n${text}\n${fence(text)}`;
  });
}
