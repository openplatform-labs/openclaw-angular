import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import {
  type DecisionModelEntry,
  decisionModelPickerParams,
  type DecisionModelPickerParams,
} from "@ui/components/model-picker-options.ts";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { flag } from "../carbon/carbon-element";
import { ModelParamsPicker } from "./model-params-picker";

export type { DecisionModelEntry };

registerEnglishCatalog(registerModelControlsEnglish);

/** The small model that decides on routine questions. `null` inherits it or, without `inherit`, turns it off. */
@Component({
  selector: "app-decision-model-picker",
  imports: [ModelParamsPicker],
  template: `<app-model-params-picker [params]="params()" />`,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DecisionModelPicker {
  readonly pickerId = input.required<string>();
  readonly models = input.required<readonly DecisionModelEntry[]>();
  readonly value = input<string | null>();
  /** Offers the model of a wider setting as well. */
  readonly inherit = input<DecisionModelPickerParams["inherit"]>();
  readonly disabled = input(false, { transform: flag });
  readonly triggerTitle = input<string>();

  readonly valueChange = output<string | null>();
  readonly opened = output();

  protected readonly params = computed(() =>
    decisionModelPickerParams(
      {
        id: this.pickerId(),
        models: this.models(),
        value: this.value(),
        inherit: this.inherit(),
        disabled: this.disabled(),
        title: this.triggerTitle(),
        onOpen: () => this.opened.emit(),
        onChange: (model) => this.valueChange.emit(model),
      },
      t,
    ),
  );
}
