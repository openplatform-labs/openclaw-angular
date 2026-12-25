import { ChangeDetectionStrategy, Component, input, model } from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { SensitiveInput } from "../ui/sensitive-input";
import { rowControl } from "./row-inputs";

let instances = 0;

/** A secret in the size of a row: `<app-settings-secret-input [(value)]="token" />`. */
@Component({
  selector: "app-settings-secret-input",
  imports: [SensitiveInput],
  template: `
    <app-sensitive-input
      size="sm"
      [inputId]="id"
      [label]="row.name()"
      [placeholder]="placeholder()"
      [disabled]="disabled() || row.readOnly()"
      [readOnly]="row.saving()"
      [invalid]="invalid()"
      [(value)]="value"
      [(revealed)]="revealed"
    />
  `,
  styles: `
    :host {
      display: block;
      flex: 0 1 auto;
      width: 340px;
      min-width: 0;
      max-width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSecretInput {
  readonly value = model.required<string>();
  readonly revealed = model(false);
  /** Needed outside a settings row. */
  readonly label = input<string>();
  readonly placeholder = input("");
  readonly disabled = input(false, { transform: flag });
  readonly invalid = input(false, { transform: flag });

  protected readonly id = `app-settings-secret-${(instances += 1)}`;
  protected readonly row = rowControl(this);
}
