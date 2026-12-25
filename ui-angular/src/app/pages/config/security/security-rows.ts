import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerPreferencesEnglish } from "@ui/i18n/locales/en-preferences.ts";
import { PROFILE_OPTIONS } from "@ui/lib/agents/tool-catalog.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { gatewayCommandDefaults } from "@ui/pages/config/gateway-command-defaults.ts";
import type { extractQuickSettingsSecurity } from "@ui/pages/config/security-model.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsStatus, SettingsValue } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { gatewayAuthFact, networkAccessFact } from "./gateway-access";

registerEnglishCatalog(registerPreferencesEnglish);

export type SecurityFacts = ReturnType<typeof extractQuickSettingsSecurity>;
export type SecurityDestination = "infrastructure" | "devices" | "approvals";

/** Who reaches the gateway, and what agents may do. */
@Component({
  selector: "app-security-rows",
  imports: [
    SettingsNavRow,
    SettingsPage,
    SettingsSection,
    SettingsSelectRow,
    SettingsStatus,
    SettingsToggleRow,
    SettingsValue,
    TranslatePipe,
  ],
  templateUrl: "./security-rows.html",
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecurityRows {
  readonly security = input.required<SecurityFacts>();
  readonly busy = input.required<boolean>();
  readonly openPage = output<SecurityDestination>();
  readonly browserEnabledChange = output<boolean>();
  /** Empty for the default. */
  readonly toolProfileChange = output<string>();

  protected readonly auth = computed(() => {
    const { gatewayAuth, gatewayAuthReported } = this.security();
    return gatewayAuthFact(gatewayAuth, gatewayAuthReported);
  });
  protected readonly network = computed(() =>
    networkAccessFact(this.security().networkAccess, this.security().gatewayAuth),
  );
  protected readonly commands = computed(() => gatewayCommandDefaults(this.security().execPolicy));
  private readonly knownProfile = computed(() =>
    PROFILE_OPTIONS.some(({ id }) => id === this.security().toolProfile),
  );
  protected readonly profiles = computed(() => {
    const { toolProfile } = this.security();
    return [
      { value: "", label: t("quickSettings.security.toolProfileUnset") },
      ...PROFILE_OPTIONS.map(({ id, labelKey }) => ({ value: String(id), label: t(labelKey) })),
      ...(toolProfile && !this.knownProfile() ? [{ value: toolProfile, label: toolProfile }] : []),
    ];
  });
  protected readonly profileDescription = computed(() => {
    const { toolProfile } = this.security();
    const kind = toolProfile === "" ? "default" : this.knownProfile() ? toolProfile : "custom";
    return t(`quickSettings.security.toolProfileDescription.${kind}`);
  });
}
