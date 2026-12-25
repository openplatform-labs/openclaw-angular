import {
  ChangeDetectionStrategy,
  Component,
  effect,
  type ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { mediaQuery } from "../../../shared/settings-kit/media-query";
import type { SettingIdentifier } from "../../../shared/settings-kit/row-inputs";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";

/**
 * A text that has a default, with a button that goes back to it. It is stored when the person leaves
 * the field or presses Enter. A text that is not allowed stays in the field with a message.
 */
@Component({
  selector: "app-text-preference-row",
  imports: [CdsButton, CdsTextInput, SettingsRow],
  template: `
    <app-settings-row
      stacked="narrow"
      [setting]="setting()"
      [label]="label()"
      [description]="description()"
      [error]="failure()"
    >
      <cds-text-input
        #field
        hideLabel
        [size]="touch() ? 'md' : 'sm'"
        autocomplete="off"
        [attr.spellcheck]="false"
        [label]="label()"
        [maxCount]="maxLength()"
        [placeholder]="placeholder()"
        [invalid]="failure() !== null"
        [value]="value() ?? ''"
        (valueChange)="failure.set(null)"
        (change)="commit()"
      />
      <cds-button
        [size]="touch() ? 'md' : 'sm'"
        kind="tertiary"
        [attr.aria-describedby]="setting() + '-title'"
        [disabled]="!value()"
        (click)="reset()"
        >{{ resetLabel() }}</cds-button
      >
    </app-settings-row>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    cds-text-input {
      flex: 0 1 220px;
      min-width: 0;
    }

    cds-button {
      flex: none;
    }

    @media (max-width: 640px) {
      cds-text-input {
        flex: 1 1 0;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextPreferenceRow {
  readonly setting = input.required<SettingIdentifier>();
  readonly label = input.required<string>();
  readonly description = input<string>();
  readonly placeholder = input("");
  readonly maxLength = input(500);
  readonly resetLabel = input.required<string>();
  readonly value = input.required<string | undefined>();
  /** Returns the text as it is stored, or undefined for one that is not allowed. */
  readonly normalize = input.required<(text: string) => string | undefined>();
  readonly invalidMessage = input.required<string>();
  /** Undefined stands for the default. */
  readonly valueChange = output<string | undefined>();

  protected readonly failure = signal<string | null>(null);
  protected readonly touch = mediaQuery("(pointer: coarse), (max-width: 640px)");
  private readonly field =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-text-input"]>>("field");

  constructor() {
    // Another value from outside replaces the text, also one that was not allowed.
    effect(() => {
      this.value();
      untracked(() => this.failure.set(null));
    });
  }

  protected commit(): void {
    const field = this.field().nativeElement;
    const next = this.normalize()(field.value);
    if (field.value.trim() && !next) {
      this.failure.set(this.invalidMessage());
      return;
    }
    this.failure.set(null);
    field.value = next ?? "";
    this.valueChange.emit(next);
  }

  protected reset(): void {
    if (this.value()) this.valueChange.emit(undefined);
  }
}
