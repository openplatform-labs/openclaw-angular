import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  CHAT_APP_CATEGORIES,
  type ChatAppAccount,
  type ChatAppAccountSettings,
} from "@ui/pages/config/chat-app-notifications-state.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import {
  detailLevelOptions,
  inheritChoice,
  type InheritChoice,
  inheritOptions,
  type SessionScope,
  sessionScopeOptions,
  withCategory,
} from "./notification-options";

registerEnglishCatalog(registerSettingsEnglish);

type Category = (typeof CHAT_APP_CATEGORIES)[number];
type Field = "enabled" | "detailLevel" | "sessionScope" | "categories";
export type ChatAppSetting = `notifications.chatApps.${Field}.${string}`;
export type ChatAppEdit = {
  readonly setting: ChatAppSetting;
  readonly change: ChatAppAccountSettings;
};

/** One linked chat account, and what it is told about when it is on. */
@Component({
  selector: "app-chat-app-account-rows",
  imports: [SettingsSelectRow, SettingsToggleRow, TranslatePipe],
  template: `
    @let item = settings();
    @let enabled = row("enabled");
    <app-settings-toggle-row
      [setting]="enabled.setting"
      [label]="account().channelLabel + ' · ' + account().senderId"
      [description]="description()"
      [checked]="item.enabled === true"
      [status]="enabled.status"
      [disabled]="enabled.disabled"
      (checkedChange)="edited.emit({ setting: enabled.setting, change: { enabled: $event } })"
    />
    @if (item.enabled === true) {
      <div class="settings-subrows">
        @let detail = row("detailLevel");
        <app-settings-select-row
          [setting]="detail.setting"
          [label]="'configView.notifications.chatAppsDetail' | t"
          [options]="detailLevels()"
          [value]="item.detailLevel ?? 'private'"
          [status]="detail.status"
          [disabled]="detail.disabled"
          (valueChange)="edited.emit({ setting: detail.setting, change: { detailLevel: $event } })"
        />
        @let sessions = row("sessionScope");
        <app-settings-select-row
          [setting]="sessions.setting"
          [label]="'configView.notifications.sessionScope' | t"
          [options]="sessionScopes()"
          [value]="item.sessionScope ?? 'inherit'"
          [status]="sessions.status"
          [disabled]="sessions.disabled"
          (valueChange)="setSessionScope($event)"
        />
        @for (category of categories; track category) {
          @let choice = row("categories", category);
          <app-settings-select-row
            [setting]="choice.setting"
            [label]="'configView.notifications.' + category | t"
            [options]="categoryChoices()"
            [value]="choiceOf(item.categories?.[category])"
            [status]="choice.status"
            [disabled]="choice.disabled"
            (valueChange)="setCategory(category, $event)"
          />
        }
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAppAccountRows {
  readonly account = input.required<ChatAppAccount>();
  readonly settings = input.required<ChatAppAccountSettings>();
  /** The row that is being saved. It keeps the focus, the others wait. */
  readonly saving = input.required<ChatAppSetting | null>();
  readonly disabled = input.required<boolean>();
  readonly edited = output<ChatAppEdit>();

  protected readonly categories = CHAT_APP_CATEGORIES;
  protected readonly choiceOf = inheritChoice;
  protected readonly detailLevels = computed(detailLevelOptions);
  protected readonly sessionScopes = computed(() => [
    { value: "inherit" as const, label: t("configView.notifications.inheritSessionScope") },
    ...sessionScopeOptions(),
  ]);
  protected readonly categoryChoices = computed(() =>
    inheritOptions(t("configView.notifications.inherit")),
  );
  protected readonly description = computed(() => {
    const { accountId, unreachable } = this.account();
    const hint = t("configView.notifications.chatAppsAccountHint", { account: accountId });
    return unreachable
      ? `${hint} · ${t("configView.notifications.chatAppsUnreachable", { reason: unreachable })}`
      : hint;
  });

  protected row(field: Field, category?: Category) {
    const setting = this.settingOf(field, category);
    const saving = this.saving() === setting;
    return {
      setting,
      status: saving ? ("saving" as const) : null,
      disabled: this.disabled() && !saving,
    };
  }

  protected setSessionScope(value: SessionScope | "inherit"): void {
    this.edited.emit({
      setting: this.settingOf("sessionScope"),
      change: { sessionScope: value === "inherit" ? undefined : value },
    });
  }

  protected setCategory(category: Category, choice: InheritChoice): void {
    this.edited.emit({
      setting: this.settingOf("categories", category),
      change: { categories: withCategory(this.settings().categories, category, choice) },
    });
  }

  private settingOf(field: Field, category?: Category): ChatAppSetting {
    const { channelId, accountId, senderId } = this.account();
    const item = `${channelId}.${accountId}.${senderId}`;
    return `notifications.chatApps.${field}.${category ? `${item}.${category}` : item}`;
  }
}
