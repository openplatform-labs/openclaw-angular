import { ChangeDetectionStrategy, Component, computed, viewChild } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { GitHubIdentitySection } from "../../../features/github-connections/views/github-identity-view";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { AgentPanel } from "../shell/agent-panel";
import { createAgentToolAccess } from "../state/tool-access";
import type { AgentToolAccessView } from "./tool-access-view";
import { AgentToolCatalog } from "./tool-catalog";
import { AgentToolMachines } from "./tool-machines";
import { AgentToolPreview } from "./tool-preview";
import { AgentToolSettings } from "./tool-settings";

registerEnglishCatalog(registerSettingsEnglish);

/** What an agent may use: tools, SSH machines and a GitHub account. */
@Component({
  selector: "app-agent-tools",
  imports: [
    AgentToolCatalog,
    AgentToolMachines,
    AgentToolPreview,
    AgentToolSettings,
    GitHubIdentitySection,
    SettingsSection,
    SettingsSkeleton,
    TranslatePipe,
  ],
  template: `
    @let tools = page().tools;
    @if (access.hasConfig()) {
      <app-agent-tool-settings [access]="access" />
      <app-agent-tool-machines [access]="access" />
    } @else if (page().access.settings.reads.config && page().config.configLoading) {
      <app-settings-section [heading]="'agentTools.title' | t">
        <app-settings-skeleton />
      </app-settings-section>
    }
    <app-agent-tool-preview
      [access]="access"
      [tools]="tools"
      [linked]="linked()"
      (jump)="catalog()?.reveal($event)"
    />
    @for (identity of [tools.githubIdentity]; track identity) {
      <openclaw-github-identity
        [identity]="identity"
        (openConnections)="tools.onOpenGitHubConnections()"
      />
    }
    @if (access.hasConfig()) {
      @for (id of [agent().id]; track id) {
        <app-agent-tool-catalog [access]="access" [target]="tools.targetAnchorId" />
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentTools extends AgentPanel {
  protected readonly access: AgentToolAccessView = {
    ...createAgentToolAccess(
      computed(() => {
        const { access, config, tools } = this.page();
        return {
          ...tools,
          agentId: this.agent().id,
          configForm: this.configForm(),
          configLoading: config.configLoading,
          configSaving: config.configSaving,
          configDirty: config.configFormDirty,
          canUpdateConfig: access.canUpdateConfig,
          canReadConfig: access.settings.reads.config,
        };
      }),
    ),
    saving: computed(() => this.page().config.configSaving),
  };
  protected readonly catalog = viewChild(AgentToolCatalog);
  protected readonly linked = computed(
    (): ReadonlySet<string> =>
      new Set(
        this.access.hasConfig() && !this.access.catalog.pending()
          ? this.access.sections().flatMap(({ tools }) => tools.map(({ anchorId }) => anchorId))
          : [],
      ),
  );
}
