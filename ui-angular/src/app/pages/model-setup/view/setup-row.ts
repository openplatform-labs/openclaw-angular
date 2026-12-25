import { ChangeDetectionStrategy, Component, forwardRef, input } from "@angular/core";
import { SettingsRowHost, SettingsRowInputs } from "../../../shared/settings-kit/row-inputs";
import { SettingsRowText } from "../../../shared/settings-kit/settings-row-text";
import type { SetupIconEntry } from "../state/icon-loader";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { SetupIcon } from "./setup-icon";

/** A row of the settings with the icon of a provider before its text. */
@Component({
  selector: "app-setup-row",
  imports: [SettingsRowText, SetupIcon],
  template: `
    <app-setup-icon [entry]="entry()" [view]="view()" />
    <app-settings-row-text>
      <ng-content select="[data-row-label]" ngProjectAs="[data-row-label]" />
      <ng-content select="[data-row-description]" ngProjectAs="[data-row-description]" />
    </app-settings-row-text>
    <div class="settings-row__control"><ng-content /></div>
  `,
  styles: `
    /* On a narrow screen the control has a line of its own, which an install without one leaves out. */
    :host(.settings-row) > .settings-row__control:empty {
      display: none;
    }
  `,
  providers: [{ provide: SettingsRowInputs, useExisting: forwardRef(() => SetupRow) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupRow extends SettingsRowHost {
  readonly entry = input.required<SetupIconEntry>();
  readonly view = input.required<Pick<ModelSetupModel, "iconUrls" | "onIconError">>();
}
