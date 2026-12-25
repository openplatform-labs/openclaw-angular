import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { ProfileErrorRow } from "../identity/error-row";
import { ChannelAccountsStore } from "../state/linked-accounts.stores";
import { followActionFocus } from "./action-focus";

/** The chat accounts of the person, one row for each account of the gateway. */
@Component({
  selector: "app-channel-accounts",
  imports: [CdsButton, ProfileErrorRow, RetryAction, SettingsRow, SettingsStatus, TranslatePipe],
  providers: [ChannelAccountsStore],
  template: `
    <app-settings-row
      setting="profile.channelAccounts"
      [label]="'profilePage.channelAccounts.title' | t"
      [description]="'profilePage.channelAccounts.description' | t"
    >
      @if (!store.loading() && store.rows().length === 0) {
        <app-settings-status kind="muted" [label]="'profilePage.channelAccounts.none' | t" />
      }
    </app-settings-row>
    @if (store.rows().length > 0) {
      <div class="settings-subrows">
        @for (row of store.rows(); track row.key) {
          <app-settings-row info stacked="narrow" [label]="row.title">
            <span data-row-description>
              @if (row.linked) {
                <span class="settings-row__meta">
                  <app-settings-status
                    kind="ok"
                    [label]="'profilePage.channelAccounts.linked' | t"
                  />
                  <span class="identity-account">{{ row.account.senderIds.join(", ") }}</span>
                </span>
              } @else if (row.code; as code) {
                <span class="profile-channel-code">
                  {{
                    "profilePage.channelAccounts.sendCode" | t: { expires: time(code.expiresAt) }
                  }}
                  <code class="profile-channel-code__value">link {{ code.code }}</code>
                </span>
              } @else {
                <app-settings-status
                  kind="muted"
                  [label]="'profilePage.channelAccounts.notConnected' | t"
                />
              }
            </span>
            @if (row.linked) {
              <cds-button
                size="sm"
                kind="tertiary"
                [disabled]="!store.available() || store.busy()"
                (click)="store.disconnect(row.account)"
                ><span aria-hidden="true">{{ "profilePage.channelAccounts.remove" | t }}</span
                ><span class="sr-only">{{
                  "profilePage.channelAccounts.removeLabel" | t: { channel: row.account.label }
                }}</span></cds-button
              >
            } @else if (row.code) {
              <cds-button
                size="sm"
                kind="ghost"
                [disabled]="store.busy()"
                (click)="store.disconnect(row.account)"
                >{{ "common.cancel" | t }}</cds-button
              >
            } @else {
              <cds-button
                size="sm"
                kind="tertiary"
                [disabled]="!store.available() || store.busy()"
                (click)="store.requestCode(row.account)"
                ><span aria-hidden="true">{{ "profilePage.channelAccounts.connect" | t }}</span
                ><span class="sr-only">{{
                  "profilePage.channelAccounts.connectLabel" | t: { channel: row.account.label }
                }}</span></cds-button
              >
            }
          </app-settings-row>
        }
      </div>
    }
    <app-profile-error-row [message]="store.error()">
      <app-retry-action (retry)="store.load()" />
    </app-profile-error-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelAccounts {
  protected readonly store = inject(ChannelAccountsStore);

  constructor() {
    const { store } = this;
    followActionFocus(() => [store.busy(), store.rows()]);
  }

  protected time(expiresAt: number): string {
    i18nRevision();
    return new Date(expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
}
