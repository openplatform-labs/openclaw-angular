import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { registerPluginConsentEnglish } from "@ui/i18n/locales/en-plugin-consent.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import type { PluginsInspectResult } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { PluginArtTile, type RegisterPluginIcon } from "../detail/art-tile";
import { PluginRetryError } from "../detail/retry-error";
import type { PluginConsentState } from "../state/consent-state";
import { ConsentRows } from "./consent-rows";
import {
  capabilityRows,
  declaredRows,
  grantRows,
  provenance,
  sourceSummary,
  trustSummary,
} from "./consent-model";

registerEnglishCatalog(registerPluginManagementEnglish);
registerEnglishCatalog(registerPluginConsentEnglish);

/**
 * What a plugin declares and what it may do, before its code runs. It can be accepted only after
 * the gateway has read the files of the plugin.
 */
@Component({
  selector: "app-plugin-consent-dialog",
  imports: [
    Button,
    ConsentRows,
    IconButton,
    ModalActions,
    ModalDialog,
    PluginArtTile,
    PluginRetryError,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./plugin-consent-dialog.html",
  styleUrl: "./plugin-consent-dialog.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginConsentDialog {
  readonly consent = input.required<PluginConsentState>();
  readonly inspection = input.required<PluginsInspectResult | null>();
  readonly loading = input(false, { transform: flag });
  readonly error = input<string | null>(null);
  readonly canMutate = input.required<boolean, unknown>({ transform: Boolean });
  readonly blockedReason = input<string | null>(null);
  readonly busy = input(false, { transform: flag });
  readonly iconUrl = input<string>();
  readonly iconLoading = input(false, { transform: flag });
  readonly registerIcon = input<RegisterPluginIcon>();

  readonly dismiss = output();
  readonly accept = output();
  /** Reads the files of the plugin again. */
  readonly retry = output();

  protected readonly closeIcon = close;
  protected readonly reachable = { openOnClick: true };
  protected readonly name = computed(
    () => this.inspection()?.plugin.name ?? this.consent().fallback.name,
  );
  protected readonly version = computed(
    () => this.inspection()?.plugin.version ?? this.consent().fallback.version,
  );
  protected readonly summary = computed(() =>
    sourceSummary(this.inspection(), this.consent().fallback.official),
  );
  protected readonly provenance = computed(() => provenance(this.inspection()?.source));
  protected readonly trust = computed(() => trustSummary(this.inspection()?.trust));
  protected readonly widened = computed(() => {
    const details = this.consent().details;
    const rows = details?.widened ? capabilityRows(details.widened, true) : [];
    return rows.length > 0 ? { rows, acceptedAt: details?.acceptedAt } : null;
  });
  protected readonly declared = computed(() => {
    const inspection = this.inspection();
    return inspection ? declaredRows(inspection.declared) : null;
  });
  protected readonly grants = computed(() => {
    const inspection = this.inspection();
    return inspection ? grantRows(inspection.grants, inspection.plugin.origin) : [];
  });
  protected readonly unavailable = computed(
    () =>
      !this.canMutate() ||
      this.busy() ||
      this.loading() ||
      Boolean(this.error()) ||
      !this.inspection(),
  );
  protected readonly action = computed(() =>
    this.busy() ? t("pluginsPage.working") : t("pluginConsent.enableNamed", { name: this.name() }),
  );

  protected confirm(): void {
    if (!this.unavailable()) {
      this.accept.emit();
    }
  }
}
