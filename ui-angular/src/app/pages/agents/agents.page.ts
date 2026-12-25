import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { subtitleForRoute, titleForRoute } from "@ui/app-navigation.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import type { AgentsPanel } from "@ui/lib/agents/panels.ts";
import { formatUiError, UserFacingError } from "@ui/lib/format-error.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { HubTabs, type HubTab } from "../../shared/settings-kit/hub-tabs";
import { LearnMoreLink, RetryAction } from "../../shared/settings-kit/links";
import { SettingsNavRow } from "../../shared/settings-kit/settings-nav-row";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsGroup, SettingsSection } from "../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { AgentFiles } from "./files/agent-files";
import { AgentOverview } from "./overview/agent-overview";
import { AgentsPageActions } from "./shell/page-actions";
import { AgentPanelOutlet } from "./shell/panel-outlet";
import { AgentReadNotice } from "./shell/read-notice";
import { AgentsPageService } from "./state/agents-page.service";

registerRouteSubtitlesEnglish();
registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerPluginManagementEnglish);

const TABS = [
  ["overview", "agents.tabs.overview"],
  ["files", "agents.tabs.files"],
  ["tools", "agents.tabs.tools"],
  ["skills", "agents.tabs.skills"],
  ["channels", "agents.tabs.channels"],
  ["cron", "agents.tabs.cronJobs"],
  ["memory", "agents.tabs.memory"],
] as const;

/** The save indicator of the settings already says what happened to the config. */
const REPORTED_SAVES: readonly string[] = ["error", "rejected", "conflict", "deferred"];

/** Settings of one agent: `/settings/agents/<id>/<panel>`. */
@Component({
  selector: "app-agents-page",
  imports: [
    AgentFiles,
    AgentOverview,
    AgentPanelOutlet,
    AgentReadNotice,
    AgentsPageActions,
    HubTabs,
    InlineAlert,
    LearnMoreLink,
    NgTemplateOutlet,
    RetryAction,
    SettingsEmpty,
    SettingsGroup,
    SettingsNavRow,
    SettingsPage,
    SettingsPageHeader,
    SettingsSection,
    SettingsSkeleton,
    SettingsWorkspace,
    TranslatePipe,
  ],
  templateUrl: "./agents.page.html",
  styleUrl: "./agents.page.css",
  providers: [AgentsPageService],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentsPage {
  readonly routeId = input.required<string>();

  protected readonly page = inject(AgentsPageService).view;
  protected readonly docs = "https://docs.openclaw.ai/concepts/multi-agent";
  protected readonly heading = computed(() => titleForRoute("agents", t));
  protected readonly subtitle = computed(() => subtitleForRoute("agents", t));
  protected readonly agentsHref = computed(() => pathForRoute("agents", this.page().basePath));

  protected readonly agent = computed(() => {
    const { readData, selectedAgentId } = this.page();
    return (
      readData().agentsList?.agents.find(
        ({ id, kind }) => kind !== "system" && id === selectedAgentId,
      ) ?? null
    );
  });
  protected readonly panel = computed(() => this.page().readData().agentsPanel);
  protected readonly access = computed(() => this.page().access.settings.panels[this.panel()]);
  protected readonly tabs = computed((): HubTab<AgentsPanel>[] => {
    const { panels } = this.page().access.settings;
    return TABS.filter(([value]) => panels[value] !== "denied").map(([value, key]) => ({
      value,
      label: t(key),
      disabled: panels[value] === "pending",
    }));
  });

  protected readonly configError = computed(() => {
    const { access, config } = this.page();
    const shown =
      this.access() === "available" &&
      access.settings.reads.config &&
      !config.configSaving &&
      !REPORTED_SAVES.includes(config.configAutoSaveStatus);
    return shown && config.lastError ? formatUiError(new UserFacingError(config.lastError)) : null;
  });

  protected openAgents(event: MouseEvent): void {
    handleNavigationClick(event, this.page().onOpenAgents);
  }
}
