import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { resolveTimezoneSuggestions } from "@ui/lib/timezone-suggestions.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsPickerRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import type { QuietHours } from "./notification-options";
import { TimeField } from "./time-field";
import type { WebPushState } from "./web-push-state";

registerEnglishCatalog(registerSettingsEnglish);

export type QuietHoursSetting = `notifications.${"account" | "device"}.${
  "quietHoursWindow" | "timeZone"}`;
export type QuietHoursChange = {
  readonly setting: QuietHoursSetting;
  readonly quietHours: QuietHours;
};

/** From when until when nothing notifies, and in which time zone. */
@Component({
  selector: "app-quiet-hours-rows",
  imports: [SettingsPickerRow, SettingsRow, TimeField, TranslatePipe],
  template: `
    <div class="settings-subrows">
      @let window = state().row(windowSetting());
      <app-settings-row
        [setting]="windowSetting()"
        [label]="'configView.notifications.quietHoursWindow' | t"
        [status]="window.status"
      >
        <app-time-field
          [label]="'configView.notifications.quietHoursStart' | t"
          [minutes]="quietHours().startMinute"
          [disabled]="window.disabled"
          [saving]="window.status === 'saving'"
          (minutesChange)="change(windowSetting(), { startMinute: $event })"
        />
        <span class="settings-row__value" aria-hidden="true">–</span>
        <app-time-field
          [label]="'configView.notifications.quietHoursEnd' | t"
          [minutes]="quietHours().endMinute"
          [disabled]="window.disabled"
          [saving]="window.status === 'saving'"
          (minutesChange)="change(windowSetting(), { endMinute: $event })"
        />
      </app-settings-row>
      @let zone = state().row(zoneSetting());
      <app-settings-picker-row
        [setting]="zoneSetting()"
        [label]="'configView.notifications.timeZone' | t"
        [options]="timeZones()"
        [value]="quietHours().timeZone"
        [status]="zone.status"
        [disabled]="zone.disabled"
        (valueChange)="change(zoneSetting(), { timeZone: $event })"
      />
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuietHoursRows {
  readonly state = input.required<WebPushState>();
  readonly scope = input.required<"account" | "device">();
  readonly quietHours = input.required<QuietHours>();
  readonly quietHoursChange = output<QuietHoursChange>();

  protected readonly windowSetting = computed(
    () => `notifications.${this.scope()}.quietHoursWindow` as const,
  );
  protected readonly zoneSetting = computed(
    () => `notifications.${this.scope()}.timeZone` as const,
  );
  private readonly timeZone = computed(() => this.quietHours().timeZone);
  protected readonly timeZones = computed(() =>
    resolveTimezoneSuggestions([this.timeZone()]).map((value) => ({
      value,
      label: value.replaceAll("_", " "),
    })),
  );

  protected change(setting: QuietHoursSetting, change: Partial<QuietHours>): void {
    this.quietHoursChange.emit({ setting, quietHours: { ...this.quietHours(), ...change } });
  }
}
