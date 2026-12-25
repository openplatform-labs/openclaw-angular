import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import send from "@carbon/icons/es/send/16.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { t as errorText } from "@ui/lib/local-error-catalog.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { COMMUNICATION_SETTINGS_TARGET_IDS } from "@ui/pages/config/settings-targets.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsStatus,
  type SettingsStatusKind,
} from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { type ConfigPageProps, injectConfigProps } from "../appearance-preferences/config-props";

registerEnglishCatalog(registerSettingsEnglish);

type Native = NonNullable<ConfigPageProps["nativeNotifications"]>;
type Presented = { readonly completion: Promise<unknown>; readonly retired: Promise<void> };

const PERMISSIONS: Record<
  Native["permission"],
  { readonly kind: SettingsStatusKind; readonly label: string }
> = {
  granted: { kind: "ok", label: "configView.notifications.granted" },
  denied: { kind: "danger", label: "configView.notifications.denied" },
  notDetermined: { kind: "accent", label: "configView.notifications.notRequested" },
  unknown: { kind: "muted", label: "configView.notifications.checking" },
};

/** Notifications of the desktop app, which asks the system and sends them itself. */
@Component({
  selector: "app-native-notifications",
  imports: [Button, SettingsRow, SettingsSection, SettingsStatus, TranslatePipe],
  template: `
    <app-settings-section [id]="target" [heading]="'configView.notifications.nativeTitle' | t">
      <span class="sr-only" role="status" aria-live="polite">{{
        announcement() && (announcement() | t)
      }}</span>
      <app-settings-row
        setting="notifications.permission"
        [label]="'configView.notifications.permission' | t"
        [description]="
          native().permission === 'denied'
            ? ('configView.notifications.nativeBlockedHint' | t)
            : null
        "
      >
        <app-settings-status [kind]="permission().kind" [label]="permission().label | t" />
        @switch (native().permission) {
          @case ("granted") {
            <button
              appButton
              type="button"
              kind="tertiary"
              [icon]="send"
              [busy]="sending()"
              (click)="sendTest()"
            >
              {{
                (sending()
                  ? "configView.notifications.sendingTest"
                  : "configView.notifications.sendTest"
                ) | t
              }}
            </button>
          }
          @case ("notDetermined") {
            <button
              appButton
              type="button"
              kind="primary"
              (click)="props().onNativeNotificationsRequestPermission()"
            >
              {{ "configView.notifications.enable" | t }}
            </button>
          }
          @case ("denied") {
            <button
              appButton
              type="button"
              kind="tertiary"
              (click)="props().onNativeNotificationsRequestPermission()"
            >
              {{ "configView.notifications.openSystemSettings" | t }}
            </button>
          }
        }
      </app-settings-row>
      @if (sending() || native().test?.state === "sent") {
        <app-settings-row info [label]="'configView.notifications.testOutcome' | t">
          <app-settings-status
            [kind]="sending() ? 'accent' : 'ok'"
            [label]="
              (sending()
                ? 'configView.notifications.sendingTest'
                : 'configView.notifications.testQueued'
              ) | t
            "
          />
        </app-settings-row>
      }
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NativeNotificationsSection {
  readonly native = input.required<Native>();

  protected readonly props = injectConfigProps();
  protected readonly target = COMMUNICATION_SETTINGS_TARGET_IDS.notifications;
  protected readonly send = send;
  protected readonly permission = computed(() => PERMISSIONS[this.native().permission]);
  protected readonly announcement = computed(() => {
    const { permission, test } = this.native();
    return test?.state === "sent"
      ? "configView.notifications.testQueued"
      : test?.state === "error" && permission === "denied"
        ? "configView.notifications.nativeBlockedHint"
        : "";
  });

  private readonly presented = signal<Presented | null>(null);
  protected readonly sending = computed(() => {
    const presented = this.presented();
    return (
      this.native().test?.state === "pending" ||
      (presented !== null && presented.retired === this.props().presentationRetired())
    );
  });

  protected async sendTest(): Promise<void> {
    const { onNativeNotificationsSendTest, presentationRetired } = this.props();
    const retired = presentationRetired();
    const completion = onNativeNotificationsSendTest();
    if (!completion || completion === this.presented()?.completion) {
      return;
    }
    const presented = { completion, retired };
    this.presented.set(presented);
    const result = await Promise.race([completion, retired]);
    this.presented.update((current) => (current === presented ? null : current));
    // A refused permission has its own words in the row above.
    if (
      result?.test?.state === "error" &&
      result.permission !== "denied" &&
      retired === this.props().presentationRetired()
    ) {
      showToast({ severity: "error", message: errorText("notificationErrors.testFailed") });
    }
  }
}
