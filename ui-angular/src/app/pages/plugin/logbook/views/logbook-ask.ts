import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsTextInput } from "../../../../shared/carbon/elements/text-input";
import { Button } from "../../../../shared/ui/button";
import type { LogbookActions } from "../state/logbook-actions";
import type { LogbookModel } from "../state/logbook-state";

/** A question about the day that is shown, and its answer. */
@Component({
  selector: "app-logbook-ask",
  imports: [Button, CdsTextInput, TranslatePipe],
  template: `
    <section class="logbook-side__card">
      <h2 class="card-title">{{ "logbook.ask.title" | t }}</h2>
      <form
        class="logbook-ask__form"
        (submit)="submit($event)"
        (keydown.enter)="enter($event)"
        (keyup)="clearCompositionEnd($event)"
        (focusout)="clearCompositionEnd($event)"
        (compositionend)="recordCompositionEnd($event)"
      >
        <cds-text-input
          class="logbook-ask__input"
          size="sm"
          autocomplete="off"
          hideLabel
          [label]="'logbook.ask.title' | t"
          [placeholder]="'logbook.ask.placeholder' | t"
          [(value)]="question"
        />
        <button
          appButton
          type="submit"
          kind="tertiary"
          [busy]="busy()"
          [disabled]="model().offline || (!question().trim() && !busy())"
          [attr.aria-disabled]="busy() ? 'true' : null"
        >
          {{ "logbook.ask.submit" | t }}
        </button>
      </form>
      <div role="status">
        @if (model().state.askAnswer; as answer) {
          <p class="logbook-ask__answer">{{ answer }}</p>
        }
      </div>
    </section>
  `,
  styleUrl: "./side-card.css",
  styles: `
    .logbook-ask__form {
      display: flex;
      gap: 6px;
      align-items: center;
    }

    .logbook-ask__input {
      flex: 1;
      min-width: 0;
    }

    [role="status"]:empty {
      display: none;
    }

    .logbook-ask__answer {
      margin: 0;
      padding: 10px;
      border-radius: var(--radius-md);
      background: color-mix(in oklab, var(--panel) 70%, transparent);
      font-size: calc(13px * var(--control-ui-text-scale, 1));
      line-height: 1.5;
      overflow-wrap: anywhere;
      user-select: text;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogbookAsk {
  readonly model = input.required<LogbookModel>();
  readonly actions = input.required<LogbookActions>();

  protected readonly question = signal("");
  protected readonly busy = computed(
    () => this.actions().askPending() || this.model().state.askLoading,
  );
  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly recordCompositionEnd = recordCompositionEnd;

  /** Enter in a Carbon field does not submit the form. */
  protected enter(event: Event): void {
    const [field] = event.composedPath();
    if (
      event instanceof KeyboardEvent &&
      field instanceof HTMLInputElement &&
      !isComposingKeyboardEvent(event)
    ) {
      this.submit(event);
    }
  }

  protected submit(event: Event): void {
    event.preventDefault();
    void this.actions().ask(this.question());
  }
}
