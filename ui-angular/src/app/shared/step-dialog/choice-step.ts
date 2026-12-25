import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  viewChildren,
} from "@angular/core";
import { nextRadio } from "@ui/components/solid/radio-navigation.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsButton } from "../carbon/elements/button";
import { ChannelPicker, type ChannelPickerOption } from "../select/channel-picker";
import { SelectPicker } from "../select/select-picker";
import { StepActions } from "./step-actions";
import { StepAnswer } from "./step-answer";
import { StepContext } from "./step-context";
import { StepOption } from "./step-option";
import { StepOptionCard } from "./step-option-card";
import { StepStatus } from "./step-status";

/**
 * One of some options. Two are buttons that answer at once, more are a picker. In a dialog a picked
 * option waits for "Continue", and up to four options with explanations are cards.
 */
@Component({
  selector: "app-choice-step",
  imports: [
    CdsButton,
    ChannelPicker,
    SelectPicker,
    StepActions,
    StepAnswer,
    StepOption,
    StepOptionCard,
    StepStatus,
    TranslatePipe,
  ],
  template: `
    @switch (layout()) {
      @case ("buttons") {
        <app-step-status />
        <app-step-actions>
          <div
            class="buttons"
            role="group"
            [attr.aria-label]="context.questionLabel()"
            [attr.aria-describedby]="context.errorId()"
          >
            @for (option of options(); track $index; let first = $first) {
              <cds-button
                size="md"
                [kind]="first ? 'primary' : 'secondary'"
                [attr.data-modal-primary-focus]="first ? '' : null"
                [disabled]="context.busy()"
                (click)="context.submit(option.value)"
                ><app-step-option [option]="option"
              /></cds-button>
            }
          </div>
        </app-step-actions>
      }
      @case ("cards") {
        <div
          class="cards"
          role="radiogroup"
          [attr.aria-label]="context.questionLabel()"
          [attr.aria-describedby]="context.errorId()"
          (keydown)="move($event)"
        >
          @for (option of options(); track $index; let index = $index) {
            <button
              #card
              appStepOptionCard
              role="radio"
              [option]="option"
              [chosen]="index === selected()"
              [disabled]="context.busy()"
              [tabindex]="index === (selected() < 0 ? 0 : selected()) ? 0 : -1"
              [attr.aria-checked]="index === selected()"
              [attr.data-modal-primary-focus]="
                index === (selected() < 0 ? 0 : selected()) ? '' : null
              "
              (click)="current.set(option.value)"
            ></button>
          }
        </div>
      }
      @case ("channels") {
        <openclaw-channel-picker
          [label]="context.questionLabel()"
          [options]="channels()"
          [value]="channel()"
          [disabled]="context.busy()"
          [invalid]="context.invalid()"
          [describedBy]="context.errorId()"
          (valueChange)="current.set($event)"
        />
      }
      @default {
        <openclaw-select-picker
          [label]="context.questionLabel()"
          [options]="entries()"
          [value]="selected() < 0 ? null : '' + selected()"
          [disabled]="context.busy()"
          [invalid]="context.invalid()"
          [describedBy]="context.errorId()"
          (valueChange)="pick($event)"
        />
      }
    }
    @if (layout() !== "buttons") {
      <app-step-status />
      @if (confirms()) {
        <app-step-actions>
          <app-step-answer
            [label]="'modelSetup.wizard.continue' | t"
            [disabled]="selected() < 0"
            (answer)="context.submit(current())"
          />
        </app-step-actions>
      } @else if (context.leading()) {
        <app-step-actions />
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      /* Carbon keeps the label of a stretched button at the top. */
      align-items: center;
      min-width: 0;
    }

    cds-button {
      --step-option-hint: currentColor;

      max-width: 100%;
    }

    /* As high as the text field of the other steps. */
    openclaw-select-picker,
    openclaw-channel-picker {
      --settings-control-height: 40px;
    }

    .cards {
      display: grid;
      gap: var(--space-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChoiceStep {
  protected readonly context = inject(StepContext);

  protected readonly options = computed(() => this.context.step().options ?? []);
  /** The picked value, until the owner has another one. */
  protected readonly current = linkedSignal(() => this.context.value());
  protected readonly selected = computed(() =>
    this.options().findIndex((option) => Object.is(option.value, this.current())),
  );
  protected readonly layout = computed(() => {
    const options = this.options();
    if (this.context.presentation() !== "channels") {
      return options.length <= 2 ? "buttons" : "picker";
    }
    if (this.context.channelSelect() && options.every(({ value }) => typeof value === "string")) {
      return "channels";
    }
    return options.length <= 4 && options.every(({ hint }) => Boolean(hint)) ? "cards" : "picker";
  });
  protected readonly confirms = computed(() => this.context.presentation() !== "embedded");
  protected readonly entries = computed(() =>
    this.options().map(({ label, hint }, index) => ({
      value: String(index),
      label,
      description: hint,
    })),
  );
  protected readonly channels = computed(() =>
    this.options().map(({ value, label, hint }): ChannelPickerOption => ({
      value: String(value),
      label,
      description: hint,
      kind: "channel",
    })),
  );
  protected readonly channel = computed(() => {
    const value = this.options()[this.selected()]?.value;
    return typeof value === "string" ? value : null;
  });

  private readonly cards = viewChildren<unknown, ElementRef<HTMLButtonElement>>("card", {
    read: ElementRef,
  });

  protected pick(entry: string): void {
    const value = this.options()[Number(entry)]?.value;
    this.current.set(value);
    if (!this.confirms()) this.context.submit(value);
  }

  protected move(event: KeyboardEvent): void {
    const cards = this.cards().map((card) => card.nativeElement);
    const next = this.context.busy() ? undefined : nextRadio(event, cards);
    if (!next) return;
    event.preventDefault();
    this.current.set(this.options()[cards.findIndex((card) => card === next)]?.value);
    next.focus();
  }
}
