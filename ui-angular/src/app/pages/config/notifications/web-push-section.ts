import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import send from "@carbon/icons/es/send/16.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { COMMUNICATION_SETTINGS_TARGET_IDS } from "@ui/pages/config/settings-targets.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsGroup, SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { injectConfigProps } from "../appearance-preferences/config-props";
import { AccountNotificationPreferences } from "./account-preferences";
import { DeviceNotificationPreferences } from "./device-preferences";
import { createWebPushState } from "./web-push-state";

registerEnglishCatalog(registerSettingsEnglish);

/** Notifications of the browser: whether they arrive here, and about what. */
@Component({
  selector: "app-web-push-section",
  imports: [
    AccountNotificationPreferences,
    Button,
    DeviceNotificationPreferences,
    SettingsGroup,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    <app-settings-section
      [id]="target"
      [heading]="'configView.notifications.title' | t"
      [description]="
        state.push().permission === 'install-required'
          ? ('configView.notifications.iosInstallRequired' | t)
          : null
      "
    >
      <app-settings-row
        setting="notifications.pushSubscription"
        [label]="'configView.notifications.status' | t"
        [description]="state.statusHint()"
        [error]="failure()"
      >
        <app-settings-status [kind]="state.statusKind()" [label]="state.statusLabel()" />
        @if (state.actionsShown()) {
          @if (state.subscribed()) {
            <button
              appButton
              type="button"
              kind="tertiary"
              [icon]="close"
              [busy]="state.running('unsubscribe')"
              [disabled]="blocked('unsubscribe')"
              (click)="state.unsubscribe()"
            >
              {{ "configView.notifications.unsubscribe" | t }}
            </button>
            @if (state.registered() && state.push().canManage) {
              <button
                appButton
                type="button"
                kind="tertiary"
                [icon]="send"
                [busy]="state.running('test')"
                [disabled]="blocked('test')"
                (click)="state.test()"
              >
                {{ "configView.notifications.testAllBrowsers" | t }}
              </button>
            }
          } @else {
            <button
              appButton
              type="button"
              kind="primary"
              [busy]="state.busy()"
              [disabled]="!props().connected"
              (click)="state.subscribe()"
            >
              {{
                (state.busy()
                  ? "configView.notifications.subscribing"
                  : "configView.notifications.enable"
                ) | t
              }}
            </button>
          }
        }
      </app-settings-row>
    </app-settings-section>
    @if (state.read() === "failed") {
      <app-settings-group>
        <app-settings-row info [label]="'configView.notifications.preferencesUnavailable' | t" />
      </app-settings-group>
    } @else if (state.read() === "ready" && state.push().canReadPreferences) {
      @if (state.preferences(); as preferences) {
        @if (preferences.durableIdentity) {
          <app-account-notification-preferences [state]="state" [preferences]="preferences.user" />
        }
        <app-device-notification-preferences [state]="state" [preferences]="preferences.device" />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebPushSection {
  protected readonly props = injectConfigProps();
  protected readonly state = createWebPushState(this.props);
  protected readonly target = COMMUNICATION_SETTINGS_TARGET_IDS.notifications;
  protected readonly close = close;
  protected readonly send = send;

  protected readonly failure = computed(() => {
    const { error } = this.state.push();
    return error ? formatUiExternalText(error) : null;
  });
  /** The button that was pressed shows the work, the other one waits. */
  protected blocked(command: "unsubscribe" | "test"): boolean {
    return !this.props().connected || (this.state.busy() && !this.state.running(command));
  }
}
