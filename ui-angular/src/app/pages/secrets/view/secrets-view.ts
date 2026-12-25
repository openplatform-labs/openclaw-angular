import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { DocsLink, RetryAction } from "../../../shared/settings-kit/links";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SecretsPageStore } from "../state/secrets-page.store";
import { SecretEntryRow } from "./secret-entry-row";
import { SecretsDialog } from "./secrets-dialog";

/** The list of the store with its editors. The value of a protected secret never comes here. */
@Component({
  selector: "app-secrets-view",
  imports: [
    CdsButton,
    DocsLink,
    IconDirective,
    InlineAlert,
    RetryAction,
    SecretEntryRow,
    SecretsDialog,
    SettingsEmpty,
    SettingsPage,
    SettingsSection,
    SettingsSkeleton,
    TranslatePipe,
  ],
  templateUrl: "./secrets-view.html",
  styleUrl: "./secrets.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretsView {
  protected readonly store = inject(SecretsPageStore);
  protected readonly addIcon = add;
  protected readonly docsUrl = "https://docs.openclaw.ai/gateway/secrets#shared-secret-store";
}
