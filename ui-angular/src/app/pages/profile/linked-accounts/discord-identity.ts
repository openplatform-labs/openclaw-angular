import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SelectPicker } from "../../../shared/select/select-picker";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { ProfileErrorRow } from "../identity/error-row";
import { DiscordIdentityStore } from "../state/linked-accounts.stores";
import { followActionFocus } from "./action-focus";

/** The Discord account of the person, as rows of the identity section. */
@Component({
  selector: "app-discord-identity",
  imports: [
    CdsButton,
    ProfileErrorRow,
    RetryAction,
    SelectPicker,
    SettingsRow,
    SettingsStatus,
    TranslatePipe,
  ],
  providers: [DiscordIdentityStore],
  template: `
    <app-settings-row
      class="profile-discord-row"
      setting="profile.discord"
      [label]="'profilePage.discord.title' | t"
    >
      <span data-row-description class="profile-discord-description">
        <span class="profile-discord-reservation" aria-hidden="true">{{
          "profilePage.discord.unavailable" | t
        }}</span>
        <span>
          @if (store.authorizationUrl()) {
            <app-settings-status kind="muted" [label]="'profilePage.discord.waiting' | t" />
          } @else if (store.linked()) {
            <span class="settings-row__meta">
              <app-settings-status kind="ok" [label]="'profilePage.discord.verified' | t" />
              @if (store.selected()?.roleDmAccess !== undefined) {
                <app-settings-status
                  [kind]="store.selected()?.roleDmAccess ? 'ok' : 'muted'"
                  [label]="
                    (store.selected()?.roleDmAccess
                      ? 'profilePage.discord.roleAllowsDms'
                      : 'profilePage.discord.noRoleDms'
                    ) | t
                  "
                />
              }
              <span class="identity-account">{{ store.selected()?.senderIds?.join(", ") }}</span>
            </span>
          } @else if (store.unavailable()) {
            {{
              (store.available() && store.accounts().length === 0
                ? "profilePage.discord.noGatewayAccount"
                : "profilePage.discord.unavailable"
              ) | t
            }}
          } @else {
            <!-- Not known while it loads or after a failure. It only keeps its place then. -->
            <span class="settings-row__meta" [style.visibility]="unknown() ? 'hidden' : null">
              <app-settings-status kind="muted" [label]="'profilePage.discord.notConnected' | t" />
            </span>
          }
        </span>
      </span>

      @if (store.linked()) {
        <cds-button
          size="sm"
          kind="tertiary"
          [disabled]="!store.available() || store.busy()"
          (click)="store.disconnect()"
          >{{ "profilePage.discord.disconnect" | t }}</cds-button
        >
      } @else if (store.authorizationUrl(); as url) {
        <cds-button
          size="sm"
          kind="tertiary"
          linkRole="link"
          target="_blank"
          rel="noopener noreferrer"
          [href]="url"
          >{{ "profilePage.discord.continue" | t }}</cds-button
        >
        <cds-button size="sm" kind="ghost" [disabled]="store.busy()" (click)="store.cancel()">{{
          "common.cancel" | t
        }}</cds-button>
      } @else if (store.unavailable()) {
        <app-settings-status kind="muted" [label]="'profilePage.discord.notConnected' | t" />
      } @else {
        <cds-button
          size="sm"
          kind="tertiary"
          [disabled]="!store.canConnect()"
          [attr.aria-busy]="store.loading() ? 'true' : null"
          (click)="store.connect()"
          ><span aria-hidden="true">{{ "profilePage.discord.connectShort" | t }}</span
          ><span class="sr-only">{{ "profilePage.discord.connect" | t }}</span></cds-button
        >
      }
    </app-settings-row>
    @if (store.accounts().length > 1) {
      <div class="settings-subrows">
        <app-settings-row info stacked="narrow" [label]="'profilePage.discord.gatewayAccount' | t">
          <openclaw-select-picker
            class="profile-account-picker"
            [label]="'profilePage.discord.gatewayAccount' | t"
            [options]="accounts()"
            [value]="store.accountId()"
            [disabled]="store.busy() || store.authorizationUrl() !== null"
            (valueChange)="store.selectAccount($event)"
          />
        </app-settings-row>
      </div>
    }
    <app-profile-error-row [message]="store.error()">
      <app-retry-action (retry)="store.load()" />
    </app-profile-error-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiscordIdentity {
  protected readonly store = inject(DiscordIdentityStore);
  protected readonly unknown = computed(() => this.store.loading() || Boolean(this.store.error()));
  protected readonly accounts = computed(() =>
    this.store.accounts().map(({ accountId }) => ({ value: accountId, label: accountId })),
  );

  constructor() {
    const { store } = this;
    followActionFocus(() => [store.busy(), store.loading(), store.authorizationUrl()]);
  }
}
