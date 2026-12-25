import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { ModelPickerParams } from "@ui/components/model-picker-options.ts";
import { ModelPicker } from "./model-picker";

export type { ModelPickerParams };

/** The model picker for logic that describes it, with its actions, in one object. */
@Component({
  selector: "app-model-params-picker",
  imports: [ModelPicker],
  template: `
    @let picker = params();
    <app-model-picker
      [pickerId]="picker.id"
      [label]="picker.label"
      [options]="picker.options"
      [value]="picker.value"
      [disabled]="picker.disabled ?? false"
      [triggerTitle]="picker.title"
      [placement]="picker.placement ?? 'bottom'"
      [searchPlaceholder]="picker.searchPlaceholder"
      [showSelectedDetail]="picker.showSelectedDetail ?? false"
      [groupByProvider]="picker.groupByProvider ?? false"
      [custom]="picker.custom"
      (valueChange)="picker.onChange($event)"
      (opened)="picker.onOpen?.()"
    />
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelParamsPicker {
  readonly params = input.required<ModelPickerParams>();
}
