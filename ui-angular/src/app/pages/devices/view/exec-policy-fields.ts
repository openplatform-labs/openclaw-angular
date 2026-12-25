import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import type { SettingIdentifier } from "../../../shared/settings-kit/row-inputs";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { DevicesPageStore } from "../state/devices-page.store";
import type { AutoAllowRow, PolicyFieldRow } from "../state/exec-approval-rows";

registerEnglishCatalog(registerDevicesEnglish);

const USE_DEFAULT = "__default__";

/** What a host does with a command, for all agents or for one of them. */
@Component({
  selector: "app-exec-policy-fields",
  imports: [CdsButton, SettingsSelectRow, SettingsToggleRow, TranslatePipe],
  template: `
    @for (field of fields(); track field.key) {
      <app-settings-select-row
        [setting]="settingOf(field.key)"
        [label]="field.title"
        [description]="field.hint"
        [options]="options(field)"
        [value]="field.value ?? useDefault"
        [disabled]="disabled()"
        (valueChange)="choose(field, $event)"
      />
    }
    @let skills = autoAllow();
    <app-settings-toggle-row
      [setting]="settingOf('autoAllowSkills')"
      [label]="'devices.execApprovals.autoAllowSkills' | t"
      [description]="'devices.execApprovals.autoAllowSkillsHint' | t"
      [checked]="skills.checked"
      [disabled]="disabled()"
      (checkedChange)="store.patchExecApprovals([...skills.path], $event)"
    >
      @if (skills.resetLabel; as reset) {
        <cds-button
          size="sm"
          kind="ghost"
          [disabled]="disabled()"
          (click)="store.removeExecApprovalsValue([...skills.path])"
          >{{ reset }}</cds-button
        >
      }
    </app-settings-toggle-row>
  `,
  styleUrl: "./styles/policy.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "device-policy__fields" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExecPolicyFields {
  readonly setting = input.required<
    "devices.execApprovals.defaults" | `devices.execApprovals.agents.${string}`
  >();
  readonly fields = input.required<readonly PolicyFieldRow[]>();
  readonly autoAllow = input.required<AutoAllowRow>();
  readonly disabled = input.required<boolean>();

  protected readonly store = inject(DevicesPageStore);
  protected readonly useDefault = USE_DEFAULT;

  protected settingOf(key: string): SettingIdentifier {
    return `${this.setting()}.${key}`;
  }

  protected options(field: PolicyFieldRow) {
    return field.options.map(({ value, label }) => ({ value: value ?? USE_DEFAULT, label }));
  }

  protected choose(field: PolicyFieldRow, value: string): void {
    const path = [...field.path];
    if (value === USE_DEFAULT) {
      this.store.removeExecApprovalsValue(path);
    } else {
      this.store.patchExecApprovals(path, value);
    }
  }
}
