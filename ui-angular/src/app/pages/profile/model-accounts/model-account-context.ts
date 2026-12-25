import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import { ModelAccountsStore } from "../state/model-accounts.store";

/** On which gateway and for whom an account is saved. */
@Component({
  selector: "app-model-account-context",
  imports: [SettingsRow, SettingsValue, TranslatePipe],
  template: `
    <app-settings-row info [label]="'profilePage.modelAccounts.gateway' | t">
      <app-settings-value mono [value]="store.gatewayEndpoint()" />
    </app-settings-row>
    <app-settings-row info [label]="'profilePage.modelAccounts.person' | t">
      <app-settings-value [value]="store.personLabel()" />
    </app-settings-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelAccountContext {
  protected readonly store = inject(ModelAccountsStore);
}
