import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Checkbox } from "../ui/checkbox";
import { StepActions } from "./step-actions";
import { StepAnswer } from "./step-answer";
import { StepContext } from "./step-context";
import { StepOption } from "./step-option";
import { StepOptionCard } from "./step-option-card";
import { StepStatus } from "./step-status";

/** Any number of options, sent together. */
@Component({
  selector: "app-multiple-choice-step",
  imports: [
    Checkbox,
    StepActions,
    StepAnswer,
    StepOption,
    StepOptionCard,
    StepStatus,
    TranslatePipe,
  ],
  template: `
    <div
      class="options"
      role="group"
      [attr.aria-label]="context.questionLabel()"
      [attr.aria-describedby]="context.errorId()"
    >
      @for (option of options(); track $index) {
        @if (context.presentation() === "channels") {
          <button
            appStepOptionCard
            [option]="option.source"
            [chosen]="option.chosen"
            [disabled]="context.busy()"
            [attr.aria-pressed]="option.chosen"
            (click)="toggle(option.source.value)"
          ></button>
        } @else {
          <div
            #row
            class="option"
            [class.off]="context.busy()"
            (click)="clickCard($event, row, option.source.value)"
          >
            <app-checkbox
              [checked]="option.chosen"
              [disabled]="context.busy()"
              [invalid]="context.invalid()"
              (checkedChange)="toggle(option.source.value)"
              ><app-step-option [option]="option.source"
            /></app-checkbox>
          </div>
        }
      }
    </div>
    <app-step-status />
    <app-step-actions>
      <app-step-answer
        [label]="'modelSetup.wizard.continue' | t"
        (answer)="context.submit([...selected()])"
      />
    </app-step-actions>
  `,
  styles: `
    :host {
      display: contents;
    }

    .options {
      display: grid;
      gap: var(--space-2);
    }

    .option {
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      cursor: var(--cursor-action);
      transition:
        border-color var(--duration-fast) var(--ease-out),
        background var(--duration-fast) var(--ease-out);

      &:hover:where(:not(.off)) {
        border-color: var(--border-hover);
        background: var(--bg-hover);
      }

      &.off {
        opacity: 0.5;
        cursor: not-allowed;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .option {
        transition: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MultipleChoiceStep {
  protected readonly context = inject(StepContext);

  protected readonly selected = computed((): readonly unknown[] => {
    const value = this.context.value();
    return Array.isArray(value) ? value : [];
  });
  protected readonly options = computed(() => {
    const selected = this.selected();
    return (this.context.step().options ?? []).map((source) => ({
      source,
      chosen: selected.some((value) => Object.is(value, source.value)),
    }));
  });

  /** The checkbox handles its own clicks. This is for the edge of the card around it. */
  protected clickCard(event: Event, card: HTMLElement, option: unknown): void {
    if (event.target === card && !this.context.busy()) this.toggle(option);
  }

  protected toggle(option: unknown): void {
    const selected = this.selected();
    const others = selected.filter((value) => !Object.is(value, option));
    this.context.toggleOption(option);
    this.context.change(others.length < selected.length ? others : [...selected, option]);
  }
}
