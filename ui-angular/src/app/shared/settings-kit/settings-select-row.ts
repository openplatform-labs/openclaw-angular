import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  input,
  model,
} from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { type PickerGroup, type PickerOption, SelectPicker } from "../select/select-picker";
import { SettingsRowHost, SettingsRowInputs } from "./row-inputs";
import { SettingsRowText } from "./settings-row-text";
import { SettingsSelect, type SettingsSelectOption } from "./settings-select";

/** A row whose control is a short list: `<app-settings-select-row [label] [options] [(value)] />`. */
@Component({
  selector: "app-settings-select-row",
  imports: [SettingsRowText, SettingsSelect],
  template: `
    <app-settings-row-text>
      <ng-content select="[data-row-label]" ngProjectAs="[data-row-label]" />
      <ng-content select="[data-row-description]" ngProjectAs="[data-row-description]" />
    </app-settings-row-text>
    <div class="settings-row__control" [class.cfg-default-control]="usingDefault()">
      <ng-content />
      <app-settings-select
        [label]="controlLabel() ?? label()"
        [options]="options()"
        [(value)]="value"
        [accept]="accept()"
        [disabled]="disabled()"
      />
    </div>
  `,
  host: { "[class.settings-row--nested]": "nested()" },
  providers: [{ provide: SettingsRowInputs, useExisting: forwardRef(() => SettingsSelectRow) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSelectRow<T extends string> extends SettingsRowHost {
  readonly value = model.required<T>();
  readonly options = input.required<readonly SettingsSelectOption<T>[]>();
  readonly controlLabel = input<string>();
  readonly disabled = input(false, { transform: flag });
  readonly nested = input(false, { transform: flag });
  /** Asked before a change. `false` refuses it, and the old value comes back. */
  readonly accept = input<(value: T) => boolean>();
}

export interface SettingsPickerOption extends PickerOption {
  /** Options with the same text stand together under it. */
  readonly group?: string;
}

/**
 * A row whose control is a picker, for a long list or options with a description. The value belongs
 * to the parent: a choice that it does not store changes nothing. While the row is saving, the picker
 * opens but takes no choice.
 */
@Component({
  selector: "app-settings-picker-row",
  imports: [SelectPicker, SettingsRowText],
  template: `
    <app-settings-row-text>
      <ng-content select="[data-row-label]" ngProjectAs="[data-row-label]" />
      <ng-content select="[data-row-description]" ngProjectAs="[data-row-description]" />
    </app-settings-row-text>
    <div class="settings-row__control" [class.cfg-default-control]="usingDefault()">
      <ng-content />
      <openclaw-select-picker
        [label]="controlLabel() ?? label()"
        [options]="options()"
        [value]="value()"
        [disabled]="disabled()"
        [readOnly]="!!readOnly()"
        [groupBy]="grouped() ? groupOf : undefined"
        (valueChange)="choose($event)"
      />
    </div>
  `,
  providers: [{ provide: SettingsRowInputs, useExisting: forwardRef(() => SettingsPickerRow) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPickerRow extends SettingsRowHost {
  readonly value = model.required<string>();
  readonly options = input.required<readonly SettingsPickerOption[]>();
  readonly controlLabel = input<string>();
  readonly disabled = input(false, { transform: flag });

  protected readonly grouped = computed(() => this.options().some((option) => option.group));
  protected readonly groupOf = ({ group }: SettingsPickerOption): PickerGroup | undefined =>
    group ? { id: group, label: group } : undefined;

  protected choose(value: string): void {
    if (!this.heldBySaving()) this.value.set(value);
  }
}
