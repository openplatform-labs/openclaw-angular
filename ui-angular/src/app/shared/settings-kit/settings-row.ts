import { ChangeDetectionStrategy, Component, forwardRef, input } from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { SettingsRowHost, SettingsRowInputs } from "./row-inputs";
import { SettingsRowText } from "./settings-row-text";

/**
 * One setting: what it is on the left, its control on the right.
 *
 *     <app-settings-row
 *       setting="local.catalogOpenTarget"
 *       stacked="narrow"
 *       [label]="'x.target' | t"
 *       [description]="'x.targetHint' | t"
 *       [status]="saving() ? 'saving' : null"
 *       [error]="failure()"
 *     >
 *       <app-settings-select [options]="targets()" [(value)]="target" />
 *     </app-settings-row>
 *
 * The controls of this folder take their name, `saving` and read-only from the row. Name every other
 * control yourself. A row that is a message takes `role="alert"` or `role="status"` as an attribute.
 */
@Component({
  selector: "app-settings-row",
  imports: [SettingsRowText],
  template: `
    <app-settings-row-text>
      <ng-content select="[data-row-label]" ngProjectAs="[data-row-label]" />
      <ng-content select="[data-row-description]" ngProjectAs="[data-row-description]" />
    </app-settings-row-text>
    <div
      class="settings-row__control"
      [class.cfg-default-control]="usingDefault()"
      [class.settings-row__control--pending]="pending()"
      [class.skeleton]="pending()"
      [attr.aria-busy]="pending() ? 'true' : null"
      [attr.inert]="pending() ? '' : null"
    >
      <ng-content />
    </div>
  `,
  host: {
    "[class.settings-row--stacked]": "stacked() === true",
    "[class.settings-row--stacked-on-narrow]": 'stacked() === "narrow"',
    "[class.settings-row--nested]": "nested()",
  },
  providers: [{ provide: SettingsRowInputs, useExisting: forwardRef(() => SettingsRow) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsRow extends SettingsRowHost {
  /** Puts the control under the text: always, or only on a narrow page. */
  readonly stacked = input(false, {
    transform: (value: boolean | "" | "narrow") => (value === "" ? true : value),
  });
  readonly nested = input(false, { transform: flag });
  /** The value is still loading. The control keeps its place, unseen and out of reach. */
  readonly pending = input(false, { transform: flag });
}
