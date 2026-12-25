import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import { ScopeUpgradeActions } from "../../../shell/pairing/scope-upgrade-actions.component";
import { ProfileIdentityStore } from "../state/identity.store";

/** What this connection may do, and how to get more. */
@Component({
  selector: "app-profile-access",
  imports: [
    CdsButton,
    ScopeUpgradeActions,
    SettingsDisclosure,
    SettingsRow,
    SettingsSection,
    SettingsValue,
    TranslatePipe,
  ],
  template: `
    @if (store.access(); as access) {
      <div id="settings-profile-access">
        <app-settings-section [heading]="'profilePage.access.title' | t">
          <app-settings-row
            info
            [label]="access.summary"
            [description]="'profilePage.access.limits' | t"
          />
          <app-settings-row
            info
            stacked="narrow"
            [label]="'profilePage.access.help' | t"
            [description]="'profilePage.access.nextStep' | t"
          >
            <cds-button
              size="sm"
              kind="tertiary"
              [disabled]="!store.canReconnect()"
              (click)="store.reconnect()"
              >{{ "profilePage.access.reconnect" | t }}</cds-button
            >
          </app-settings-row>
          @if (access.upgrade; as upgrade) {
            <app-settings-row
              setting="profile.adminAccess"
              stacked="narrow"
              [label]="'profilePage.access.adminRequest' | t"
              [description]="upgrade.text"
            >
              <app-scope-upgrade-actions
                [state]="upgrade.state"
                (requestAccess)="store.requestAdminAccess()"
                (retryRequest)="store.retryAdminAccess()"
                (cancelRequest)="store.cancelAdminAccess()"
              />
            </app-settings-row>
          }
          <app-settings-disclosure
            setting="profile.accessDetails"
            kind="quiet"
            [label]="'profilePage.access.details' | t"
          >
            <app-settings-row
              info
              stacked
              [label]="'profilePage.access.scopes' | t"
              [description]="'profilePage.access.description' | t"
            >
              @if (access.scopes?.length) {
                <app-settings-value mono class="scopes" [value]="access.scopes!.join(', ')" />
              } @else {
                <app-settings-value
                  class="scopes"
                  [value]="
                    (access.scopes ? 'profilePage.access.none' : 'profilePage.access.unknown') | t
                  "
                />
              }
            </app-settings-row>
          </app-settings-disclosure>
        </app-settings-section>
      </div>
    }
  `,
  styles: `
    .scopes {
      text-align: start;
    }
  `,
  host: { "[style.display]": "store.access() ? 'block' : 'none'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccessSection {
  protected readonly store = inject(ProfileIdentityStore);
}
