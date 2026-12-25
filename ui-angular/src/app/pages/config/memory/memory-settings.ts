import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { routeSearch } from "@ui/app-route-paths.ts";
import { registerMemoryImportEnglish } from "@ui/i18n/locales/en-memory-import.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsStatus, SettingsValue } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { Button } from "../../../shared/ui/button";
import { ConfigEditorView } from "../editor/config-editor-view";
import { ConfigPageService } from "../shell/config-page.service";
import type { MemoryAddonRow, MemoryState } from "./memory-state";

registerRouteSubtitlesEnglish();
registerEnglishCatalog(registerMemoryImportEnglish);

/** The Settings tab: engine, add-ons, the settings of the configuration, and the import. */
@Component({
  selector: "app-memory-settings",
  imports: [
    Button,
    ConfigEditorView,
    SettingsNavRow,
    SettingsPage,
    SettingsRow,
    SettingsSection,
    SettingsSelect,
    SettingsStatus,
    SettingsToggleRow,
    SettingsValue,
    TranslatePipe,
  ],
  templateUrl: "./memory-settings.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemorySettings {
  readonly memory = input.required<MemoryState>();

  protected readonly page = inject(ConfigPageService);
  protected readonly importHref = computed(
    () => this.page.view.links.memoryImport + routeSearch({ agent: this.memory().agentId() }),
  );
  protected readonly engineError = computed(() => {
    const outcome = this.memory().engine.outcome();
    return outcome?.kind === "error"
      ? `${t("memoryPage.engine.changeFailed")} ${outcome.message}`
      : null;
  });
  protected readonly engineWarning = computed(() => {
    const outcome = this.memory().engine.outcome();
    return outcome?.kind === "warning" ? outcome.message : null;
  });
  protected readonly unavailable = computed(() => {
    const { catalogLoading, engine } = this.memory();
    return engine.available() || catalogLoading()
      ? null
      : t("memoryPage.engine.catalogUnavailable");
  });

  protected addonError({ error, label }: MemoryAddonRow): string | null {
    return error === null
      ? null
      : `${t("memoryPage.addons.changeFailed", { plugin: label })} ${error}`;
  }

  protected stateOf({ state }: MemoryAddonRow): string {
    return t(state === "unknown" ? "memoryPage.addons.stateUnknown" : `common.${state}`);
  }
}
