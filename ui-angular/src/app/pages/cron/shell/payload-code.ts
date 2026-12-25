import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { MarkdownStyles } from "../../../shared/content-views/markdown-styles";
import { highlightCodeHtml } from "../../../shared/content/markdown-code-blocks";
import type { CronFormState } from "../cron-props";

/** A script or command, which can be read here but not changed. */
@Component({
  selector: "app-cron-payload-code",
  imports: [MarkdownStyles],
  template: `
    <app-markdown-styles />
    <pre
      class="code-block cron-payload-code"
      tabindex="0"
      role="region"
      [attr.id]="codeId() ?? null"
      [attr.aria-label]="label()"
      [attr.data-test-id]="codeId() ? 'cron-payload-code' : null"
    ><code class="hljs" [innerHTML]="html()"></code></pre>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    pre {
      width: 100%;
      min-height: 96px;
      max-height: 320px;
      margin: 0;
      overflow: auto;
      tab-size: 2;
      white-space: pre;

      &:focus-visible {
        outline: 2px solid var(--ring);
        outline-offset: 1px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronPayloadCode {
  readonly form = input.required<Pick<CronFormState, "payloadKind" | "payloadText">>();
  readonly label = input.required<string>();
  /** Set in the form, where an error leads to it. */
  readonly codeId = input<string>();

  /** The highlighter escapes the text, and Angular checks what it returns. */
  protected readonly html = computed(() => {
    const { payloadKind, payloadText } = this.form();
    return highlightCodeHtml(payloadText, payloadKind === "script" ? "javascript" : "bash");
  });
}
