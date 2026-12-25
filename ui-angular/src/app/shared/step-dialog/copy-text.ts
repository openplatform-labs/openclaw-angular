import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input, linkedSignal } from "@angular/core";
import copyIcon from "@carbon/icons/es/copy/16.js";
import { handleCopyButton } from "@ui/components/copy-button-state.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Button } from "../ui/button";

/**
 * A button with words that copies `text`, and says so for a moment in place of its label. It keeps
 * its size, and the longer message about a failure floats below it.
 */
@Component({
  selector: "app-copy-text",
  imports: [Button, NgTemplateOutlet, TranslatePipe],
  template: `
    <ng-template #words>
      <span class="words">
        @let copied = "common.copied" | t;
        <span [class.shown]="result() !== copied">{{ label() }}</span>
        <span [class.shown]="result() === copied">{{ copied }}</span>
      </span>
    </ng-template>

    @for (source of [{ text: text() }]; track source.text) {
      @if (kind() === "link") {
        <button
          type="button"
          class="link"
          [attr.aria-label]="label()"
          (click)="copy($event, source.text, feedback)"
        >
          <ng-container [ngTemplateOutlet]="words" />
        </button>
      } @else {
        <button
          type="button"
          appButton
          [kind]="kind() === 'ghost' ? 'ghost' : 'tertiary'"
          [size]="size()"
          [icon]="kind() === 'ghost' ? copyIcon : undefined"
          [attr.aria-label]="label()"
          (click)="copy($event, source.text, feedback)"
        >
          <ng-container [ngTemplateOutlet]="words" />
        </button>
      }
      <span
        #feedback
        role="status"
        hidden
        [class]="result() === ('common.copyFailed' | t) ? 'failed' : 'sr-only'"
      ></span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
    }

    .words {
      display: inline-grid;

      > span {
        grid-area: 1 / 1;
        visibility: hidden;
      }

      > .shown {
        visibility: visible;
      }
    }

    .link {
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;

      /* Not on the button, because a decoration does not reach into the grid. */
      .shown {
        text-decoration: underline;
        text-underline-offset: 3px;
      }

      &:hover {
        color: var(--text);
      }
    }

    .failed {
      position: absolute;
      z-index: 1;
      inset-block-start: calc(100% + 4px);
      inset-inline-start: 50%;
      width: max-content;
      padding: 4px 8px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--popover);
      color: var(--danger);
      font-size: var(--control-ui-text-xs);
      translate: -50%;

      &[hidden] {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CopyText {
  readonly text = input.required<string>();
  readonly label = input.required<string>();
  readonly kind = input<"button" | "ghost" | "link">("button");
  readonly size = input<"sm" | "md">("sm");

  protected readonly copyIcon = copyIcon;
  protected readonly result = linkedSignal<string, string | undefined>({
    source: this.text,
    computation: () => undefined,
  });

  protected copy(event: Event, text: string, feedback: HTMLElement): void {
    void handleCopyButton(event, text, this.label(), {
      feedback,
      onFeedback: (label) => this.result.set(label),
    });
  }
}
