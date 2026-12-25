import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  input,
  linkedSignal,
  output,
  viewChild,
} from "@angular/core";
import { flag } from "../../../shared/carbon/carbon-element";

export interface TalkNumberRange {
  readonly min: number;
  readonly max?: number;
  readonly step: number | "any";
}

type Field = HTMLInputElement | HTMLTextAreaElement;

/**
 * A text of a settings row. Unfinished text stays in the field itself, which is written only when
 * `value` changes, and counts once the field is left or Enter is pressed. What the browser rejects as
 * a number is marked and goes nowhere.
 */
@Component({
  selector: "app-talk-field",
  template: `
    @if (multiline()) {
      <textarea
        #field
        class="settings-input"
        [class.settings-input--prose]="!code()"
        rows="3"
        [attr.aria-label]="label()"
        [attr.placeholder]="placeholder()"
        [disabled]="disabled()"
        (change)="settle(field)"
      ></textarea>
    } @else {
      <input
        #field
        class="settings-input"
        [attr.type]="number() ? 'number' : 'text'"
        [attr.min]="number()?.min"
        [attr.max]="number()?.max"
        [attr.step]="number()?.step"
        [attr.aria-label]="label()"
        [attr.aria-invalid]="rejected() === null ? null : 'true'"
        [attr.placeholder]="placeholder()"
        [disabled]="disabled()"
        (change)="settle(field)"
      />
    }
  `,
  styleUrl: "../../../shared/config-form/styles/field.css",
  host: { "[style.display]": "'contents'" },
  styles: `
    .settings-input {
      flex: 0 1 340px;
      width: 340px;

      &[type="number"] {
        flex-basis: 110px;
        width: 110px;
      }
    }

    @media (max-width: 640px) {
      .settings-input:not([type="number"]) {
        flex: 1 1 100%;
        width: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkField {
  readonly label = input.required<string>();
  readonly value = input("");
  readonly placeholder = input<string>();
  readonly disabled = input(false, { transform: flag });
  readonly number = input<TalkNumberRange>();
  readonly multiline = input(false, { transform: flag });
  /** Several lines that are not prose. */
  readonly code = input(false, { transform: flag });
  /** The text as it was typed. Not called `change`, because that of the field itself gets here too. */
  readonly commit = output<string>();

  private readonly field = viewChild.required<ElementRef<Field>>("field");
  /** Why the browser rejects the number. */
  readonly rejected = linkedSignal<string, string | null>({
    source: this.value,
    computation: () => null,
  });

  constructor() {
    afterRenderEffect({
      write: () => {
        const { nativeElement } = this.field();
        const value = this.value();
        if (nativeElement.value !== value) nativeElement.value = value;
      },
    });
  }

  protected settle(field: Field): void {
    this.rejected.set(field.validity.valid ? null : field.validationMessage);
    if (field.validity.valid) this.commit.emit(field.value);
  }
}
