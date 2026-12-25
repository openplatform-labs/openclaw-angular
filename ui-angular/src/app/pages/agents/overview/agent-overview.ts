import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { buildAgentContext } from "@ui/lib/agents/display.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import { AgentPanel, type AgentsPageAgent } from "../shell/agent-panel";
import { createSettledRead } from "../state/settled-read";
import { AgentIdentityEditor } from "./identity-editor";
import { AgentModels } from "./agent-models";

registerEnglishCatalog(registerSettingsEnglish);

/** Who the agent is, its models, and where it works. Create a new one for another agent. */
@Component({
  selector: "app-agent-overview",
  imports: [
    AgentIdentityEditor,
    AgentModels,
    SettingsNavRow,
    SettingsRow,
    SettingsSection,
    SettingsValue,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [heading]="'agents.identity.title' | t">
      @if (identityError(); as message) {
        <span data-section-action class="error" role="alert">{{ message }}</span>
      }
      <div id="agent.identity" class="settings-row settings-row--stacked">
        <app-agent-identity-editor [page]="page()" [agent]="agent()" />
      </div>
    </app-settings-section>

    <app-agent-models
      [page]="page()"
      [agent]="shownAgent()"
      [configForm]="configForm()"
      [modelConfigForm]="modelConfigForm()"
    />

    @let facts = this.facts();
    <app-settings-section [heading]="'agents.context.title' | t">
      @if (page().access.settings.panels.files === "available") {
        <button
          appSettingsNavRow
          info
          [label]="'agents.context.workspace' | t"
          (navigate)="page().onSelectPanel('files')"
        >
          <span data-row-description class="workspace">{{ facts.workspace }}</span>
        </button>
      } @else {
        <app-settings-row info [label]="'agents.context.workspace' | t">
          <app-settings-value mono [value]="facts.workspace" />
        </app-settings-row>
      }
      @if (page().access.settings.panels.skills === "available") {
        <button
          appSettingsNavRow
          info
          [label]="'agents.context.skillsFilter' | t"
          (navigate)="page().onSelectPanel('skills')"
        >
          <app-settings-value [value]="facts.skillsLabel" />
        </button>
      } @else {
        <app-settings-row info [label]="'agents.context.skillsFilter' | t">
          <app-settings-value [value]="facts.skillsLabel" />
        </app-settings-row>
      }
      @if (facts.runtime !== "-") {
        <app-settings-row info [label]="'agents.context.runtime' | t">
          <app-settings-value mono [value]="facts.runtime" />
        </app-settings-row>
      }
    </app-settings-section>
  `,
  styles: `
    .error {
      max-width: min(56vw, 520px);
      color: var(--cds-text-error);
      font-size: var(--control-ui-text-xs);
      line-height: 1.2;
      overflow-wrap: anywhere;
    }

    .settings-row {
      padding: var(--space-4);
    }

    .workspace {
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentOverview extends AgentPanel {
  /** The gateway limits the models, so what the config says about them does not count. */
  private readonly catalogOwnsModels = computed(() => {
    const { modelCatalogRetired, modelSelectionPolicy } = this.page().overview;
    return modelCatalogRetired || modelSelectionPolicy?.restricted === true;
  });
  protected readonly modelConfigForm = computed(
    () => (this.catalogOwnsModels() ? null : this.configForm()),
    { equal: () => false },
  );
  protected readonly shownAgent = computed((): AgentsPageAgent => {
    const agent = this.agent();
    if (!this.catalogOwnsModels()) {
      return agent;
    }
    const primary = this.page().overview.modelSelectionPolicy?.defaultModel;
    return { ...agent, model: primary ? { primary } : undefined };
  });
  protected readonly facts = computed(() =>
    buildAgentContext(
      this.shownAgent(),
      this.modelConfigForm(),
      this.data().agentFilesList,
      this.defaultId(),
      this.page().agentIdentityById[this.agent().id] ?? null,
    ),
  );

  private readonly identitySave = createSettledRead(() => this.data().identityOutcome);
  protected readonly identityError = computed(() => {
    const { value, error } = this.identitySave();
    return value?.error ?? (error === undefined ? null : formatUiError(error));
  });
}
