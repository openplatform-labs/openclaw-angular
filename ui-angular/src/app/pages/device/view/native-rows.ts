import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { SettingKey } from "@ui/app/native-device-settings.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import type { SettingsSelectOption } from "../../../shared/settings-kit/settings-select";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { NativeSettings } from "../state/native-settings";

registerEnglishCatalog(registerSettingsEnglish);

const text = (key: string) => t(`configPage.deviceSettings.${key}`);

/** A switch of the app. Draws nothing for a setting that the app does not have. */
@Component({
  selector: "app-native-toggle-row",
  imports: [SettingsToggleRow],
  template: `
    @if (checked() !== undefined) {
      <app-settings-toggle-row
        [setting]="setting()"
        [label]="title()"
        [description]="description()"
        [checked]="shown()"
        [disabled]="disabled()"
        (checkedChange)="change($event)"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NativeToggleRow {
  private readonly native = inject(NativeSettings);

  readonly key = input.required<SettingKey>();
  readonly checked = input.required<boolean | undefined>();
  /** Keys of the texts, below configPage.deviceSettings. */
  readonly name = input.required<string>();
  readonly hint = input<string>();
  readonly disabled = input(false, { transform: flag });

  protected readonly setting = computed(() => `device.${this.key()}` as const);
  protected readonly title = computed(() => text(this.name()));
  protected readonly description = computed(() => {
    const hint = this.hint();
    return hint ? text(hint) : undefined;
  });
  protected readonly shown = this.native.choice(computed(() => this.checked() ?? false));

  protected change(checked: boolean): void {
    this.shown.choose(checked);
    this.native.set(this.key(), checked);
  }
}

/** A short list of the app. */
@Component({
  selector: "app-native-select-row",
  imports: [SettingsSelectRow],
  template: `
    <app-settings-select-row
      [setting]="setting()"
      [label]="title()"
      [description]="description()"
      [options]="options()"
      [value]="shown()"
      [disabled]="disabled()"
      (valueChange)="change($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NativeSelectRow {
  private readonly native = inject(NativeSettings);

  readonly key = input.required<SettingKey>();
  readonly value = input.required<string>();
  readonly options = input.required<readonly SettingsSelectOption[]>();
  readonly name = input.required<string>();
  readonly hint = input<string>();
  readonly disabled = input(false, { transform: flag });

  protected readonly setting = computed(() => `device.${this.key()}` as const);
  protected readonly title = computed(() => text(this.name()));
  protected readonly description = computed(() => {
    const hint = this.hint();
    return hint ? text(hint) : undefined;
  });
  protected readonly shown = this.native.choice(this.value);

  protected change(value: string): void {
    this.shown.choose(value);
    this.native.set(this.key(), value);
  }
}
