import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import {
  type ConfigNodeRenderParams,
  resolveConfigFieldPresentation,
} from "@ui/components/config-form.node.shared.ts";
import { hintForPath } from "@ui/components/config-form.shared.ts";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { SettingsToggleRow } from "../settings-kit/settings-toggle-row";
import { Checkbox } from "../ui/checkbox";
import { Switch } from "../ui/switch";
import { ConfigSelect } from "./config-choice";
import { ConfigFieldHelp } from "./config-field-help";
import { ConfigFieldRow } from "./config-field-row";
import { configRowCopy, schemaDefaultValueText } from "./field-copy";

/** On or off: a list when "not set" is a state of its own, a checkbox in a dense form, or a switch. */
@Component({
  selector: "app-config-boolean",
  imports: [ConfigFieldHelp, ConfigFieldRow, ConfigSelect, Checkbox, SettingsToggleRow, Switch],
  template: `
    @if (unsettable()) {
      <app-config-select [params]="params()" [options]="both" />
    } @else if (params().compact) {
      <app-config-field-row [field]="compactField()">
        <app-checkbox
          hideLabel
          [label]="field().label"
          [checked]="checked()"
          [disabled]="params().disabled"
          [accept]="change"
        />
      </app-config-field-row>
    } @else if (field().showLabel) {
      <app-settings-toggle-row
        [setting]="settingId()"
        [switchLabel]="field().label"
        [checked]="checked()"
        [disabled]="params().disabled"
        [usingDefault]="field().usingDefault"
        [accept]="change"
      >
        <span data-row-label class="cfg-toggle-label"
          ><span>{{ field().title }}</span>
          @if (copy().hasHelp) {
            <app-config-field-help
              [label]="field().label"
              [help]="field().help"
              [context]="params().helpContext"
              [defaultValue]="defaultText()"
            />
          }
        </span>
        @if (copy().summary) {
          <span data-row-description class="config-field__summary">{{ copy().summary }}</span>
        }
      </app-settings-toggle-row>
    } @else {
      <app-config-field-row [field]="field()">
        <app-switch
          [label]="field().label"
          [checked]="checked()"
          [disabled]="params().disabled"
          [accept]="change"
        />
      </app-config-field-row>
    }
  `,
  styleUrl: "./styles/row.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigBoolean {
  readonly params = input.required<ConfigNodeRenderParams>();

  protected readonly both = [true, false];
  protected readonly field = computed(() => resolveConfigFieldPresentation(this.params()));
  protected readonly compactField = computed(() => ({
    ...this.field(),
    required: false,
    helpId: undefined,
  }));
  protected readonly unsettable = computed(() => {
    const { hints, isRequired, path } = this.params();
    return !isRequired && Boolean(hintForPath(path, hints)?.placeholder);
  });
  protected readonly checked = computed(() => {
    const { schema, value } = this.params();
    return typeof value === "boolean" ? value : schema.default === true;
  });
  protected readonly settingId = computed(() => configSettingId(this.params().path));
  protected readonly defaultText = computed(() => schemaDefaultValueText(this.params().schema));
  protected readonly copy = computed(() => {
    const { help, label } = this.field();
    return configRowCopy({
      label,
      help,
      context: this.params().helpContext,
      defaultValue: this.defaultText(),
    });
  });

  protected readonly change = (checked: boolean): boolean => {
    const { onPatch, path } = this.params();
    return onPatch(path, checked) !== false;
  };
}
