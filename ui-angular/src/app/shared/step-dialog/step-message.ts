import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { StepContext } from "./step-context";

/** What a step says or asks. The setup dialog sets the first paragraph apart from the details. */
@Component({
  selector: "app-step-message",
  template: `
    @for (paragraph of paragraphs(); track $index; let first = $first) {
      <p [class.detail]="!first">{{ paragraph }}</p>
    }
  `,
  host: { "[class.question]": 'context.presentation() === "channels"' },
  styles: `
    :host {
      display: block;
      min-width: 0;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    :host(.question) {
      color: var(--text-strong);
      font-weight: 620;
      line-height: 1.4;
    }

    p {
      margin: 0;
    }

    .detail {
      margin-top: 12px;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.6;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepMessage {
  protected readonly context = inject(StepContext);
  protected readonly paragraphs = computed(() => {
    const { message } = this.context.step();
    if (!message) return [];
    const text = formatUiExternalText(message);
    return this.context.presentation() === "model-setup" ? text.split("\n\n") : [text];
  });
}
