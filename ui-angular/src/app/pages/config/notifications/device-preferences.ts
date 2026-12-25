import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { mediaQuery } from "../../../shared/settings-kit/media-query";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { NotificationAgentsRow } from "./notification-agents-row";
import {
  type DetailLevel,
  detailLevelOptions,
  type DevicePreferences as Preferences,
  inheritChoice,
  type InheritChoice,
  inheritOptions,
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
  type SessionScope,
  sessionScopeOptions,
  withCategory,
} from "./notification-options";
import { QuietHoursRows } from "./quiet-hours-rows";
import type { WebPushState } from "./web-push-state";

registerEnglishCatalog(registerSettingsEnglish);

/** What is different on this browser or app. Everything else follows the account. */
@Component({
  selector: "app-device-notification-preferences",
  imports: [
    CdsTextInput,
    NotificationAgentsRow,
    QuietHoursRows,
    SettingsRow,
    SettingsSection,
    SettingsSelectRow,
    SettingsToggleRow,
    TranslatePipe,
  ],
  templateUrl: "./device-preferences.html",
  host: { "[style.display]": "'contents'" },
  styles: `
    cds-text-input {
      width: 220px;
      max-width: 100%;

      @media (max-width: 640px) {
        width: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceNotificationPreferences {
  readonly state = input.required<WebPushState>();
  readonly preferences = input.required<Preferences>();

  protected readonly touch = mediaQuery("(pointer: coarse), (max-width: 640px)");
  protected readonly choice = inheritChoice;
  protected readonly categories = NOTIFICATION_CATEGORIES.map((category) => ({
    category,
    setting: `notifications.device.categories.${category}` as const,
    label: `configView.notifications.${category}`,
  }));
  protected readonly detailLevels = computed(() => [
    { value: "inherit" as const, label: t("configView.notifications.inheritDetail") },
    ...detailLevelOptions(),
  ]);
  protected readonly sessionScopes = computed(() => [
    { value: "inherit" as const, label: t("configView.notifications.inheritSessionScope") },
    ...sessionScopeOptions(),
  ]);
  protected readonly quietChoices = computed(() =>
    inheritOptions(t("configView.notifications.inheritQuietHours")),
  );
  protected readonly categoryChoices = computed(() =>
    inheritOptions(t("configView.notifications.inherit")),
  );

  protected setLabel(label: string): void {
    if (label !== this.preferences().label) {
      this.state().saveDevice("notifications.device.label", { label });
    }
  }

  protected setDetailLevel(value: DetailLevel | "inherit"): void {
    this.state().saveDevice("notifications.device.detailLevel", {
      detailLevel: value === "inherit" ? undefined : value,
    });
  }

  protected setSessionScope(value: SessionScope | "inherit"): void {
    this.state().saveDevice("notifications.device.sessionScope", {
      sessionScope: value === "inherit" ? undefined : value,
    });
  }

  protected setQuietHours(choice: InheritChoice): void {
    const current = this.preferences().quietHours;
    this.state().saveDevice("notifications.device.quietHours", {
      quietHours:
        choice === "inherit"
          ? undefined
          : {
              enabled: choice === "on",
              startMinute: current?.startMinute ?? 22 * 60,
              endMinute: current?.endMinute ?? 7 * 60,
              timeZone: current?.timeZone ?? "UTC",
            },
    });
  }

  protected setCategory(
    category: NotificationCategory,
    setting: `notifications.device.categories.${NotificationCategory}`,
    choice: InheritChoice,
  ): void {
    this.state().saveDevice(setting, {
      categories: withCategory(this.preferences().categories, category, choice),
    });
  }
}
