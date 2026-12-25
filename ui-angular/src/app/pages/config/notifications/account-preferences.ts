import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { NotificationAgentsRow } from "./notification-agents-row";
import {
  type AccountPreferences as Preferences,
  detailLevelOptions,
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
  sessionScopeOptions,
} from "./notification-options";
import { QuietHoursRows } from "./quiet-hours-rows";
import type { WebPushState } from "./web-push-state";

registerEnglishCatalog(registerSettingsEnglish);

/** What notifies this person on every browser and app that has no setting of its own. */
@Component({
  selector: "app-account-notification-preferences",
  imports: [
    NotificationAgentsRow,
    QuietHoursRows,
    SettingsSection,
    SettingsSelectRow,
    SettingsToggleRow,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [heading]="'configView.notifications.accountDefaults' | t">
      @for (entry of categories; track entry.setting) {
        @let row = state().row(entry.setting);
        <app-settings-toggle-row
          [setting]="entry.setting"
          [label]="entry.label | t"
          [checked]="preferences().categories[entry.category] === true"
          [status]="row.status"
          [disabled]="row.disabled"
          (checkedChange)="setCategory(entry.category, entry.setting, $event)"
        />
      }
      @let detail = state().row("notifications.account.detailLevel");
      <app-settings-select-row
        setting="notifications.account.detailLevel"
        [label]="'configView.notifications.lockScreenDetail' | t"
        [description]="'configView.notifications.lockScreenDetailHint' | t"
        [options]="detailLevels()"
        [value]="preferences().detailLevel"
        [status]="detail.status"
        [disabled]="detail.disabled"
        (valueChange)="
          state().saveAccount('notifications.account.detailLevel', { detailLevel: $event })
        "
      />
      @let sessions = state().row("notifications.account.sessionScope");
      <app-settings-select-row
        setting="notifications.account.sessionScope"
        [label]="'configView.notifications.sessionScope' | t"
        [description]="'configView.notifications.sessionScopeHint' | t"
        [options]="sessionScopes()"
        [value]="preferences().sessionScope ?? 'involving-me'"
        [status]="sessions.status"
        [disabled]="sessions.disabled"
        (valueChange)="
          state().saveAccount('notifications.account.sessionScope', { sessionScope: $event })
        "
      />
      @let quiet = state().row("notifications.account.quietHours");
      <app-settings-toggle-row
        setting="notifications.account.quietHours"
        [label]="'configView.notifications.quietHours' | t"
        [checked]="preferences().quietHours.enabled"
        [status]="quiet.status"
        [disabled]="quiet.disabled"
        (checkedChange)="setQuietHours($event)"
      />
      @if (preferences().quietHours.enabled) {
        <app-quiet-hours-rows
          scope="account"
          [state]="state()"
          [quietHours]="preferences().quietHours"
          (quietHoursChange)="
            state().saveAccount($event.setting, { quietHours: $event.quietHours })
          "
        />
      }
      @let agents = state().agents();
      <app-notification-agents-row
        setting="notifications.account.agents"
        [agentIds]="preferences().agentIds"
        [catalog]="agents.catalog"
        [load]="agents.load"
        [scope]="agents.scope"
        [submission]="agents.submissions?.user"
        [disabled]="state().locked()"
        [writePending]="state().writePending()"
        [change]="state().saveAccountAgents"
      />
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountNotificationPreferences {
  readonly state = input.required<WebPushState>();
  readonly preferences = input.required<Preferences>();

  protected readonly categories = NOTIFICATION_CATEGORIES.map((category) => ({
    category,
    setting: `notifications.account.categories.${category}` as const,
    label: `configView.notifications.${category}`,
  }));
  protected readonly detailLevels = computed(detailLevelOptions);
  protected readonly sessionScopes = computed(sessionScopeOptions);

  protected setCategory(
    category: NotificationCategory,
    setting: `notifications.account.categories.${NotificationCategory}`,
    enabled: boolean,
  ): void {
    this.state().saveAccount(setting, {
      categories: { ...this.preferences().categories, [category]: enabled },
    });
  }

  protected setQuietHours(enabled: boolean): void {
    this.state().saveAccount("notifications.account.quietHours", {
      quietHours: { ...this.preferences().quietHours, enabled },
    });
  }
}
