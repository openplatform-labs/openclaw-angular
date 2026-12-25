import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { failPanelRefresh } from "@ui/components/panel-refresh-status-state.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { FallbackChainEditor, ModelSettingsRows } from "../../../shared/model/model-settings-rows";
import { PanelRefreshStatus } from "../../../shared/panel/refresh-status";
import { MultiSelect } from "../../../shared/select/multi-select";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import type { AgentsPageAgent } from "../shell/agent-panel";
import type { AgentsPageView } from "../state/agents-page-state";
import { createAgentModelSettings } from "../state/model-settings";
import { createSettledRead } from "../state/settled-read";

registerEnglishCatalog(registerSettingsEnglish);

/** Which models an agent uses, and how. */
@Component({
  selector: "app-agent-models",
  imports: [
    FallbackChainEditor,
    ModelSettingsRows,
    MultiSelect,
    PanelRefreshStatus,
    SettingsSection,
    TranslatePipe,
  ],
  template: `
    <app-settings-section
      [heading]="'agents.overview.modelSelection' | t"
      [description]="'agents.overview.modelSelectionHelp' | t"
    >
      @if (catalogStatus(); as status) {
        <app-panel-refresh-status data-section-notice [status]="status" />
      }
      <app-model-settings-rows scope="agent" [settings]="models.settings()">
        <ng-template appFallbackChainEditor="fallback">
          @let chain = models.fallbackChain();
          <openclaw-multi-select
            class="agent-fallbacks"
            [label]="'modelProviders.defaults.fallback' | t"
            [placeholder]="'agents.overview.addFallback' | t"
            [options]="chain.options"
            [value]="chain.value"
            [isExcluded]="chain.isExcluded"
            [valueKey]="chain.keyOf"
            [allowCustom]="chain.allowCustom"
            [disabled]="chain.disabled"
            (valueChange)="chain.change($event)"
            (opened)="page().overview.onModelCatalogOpen()"
          />
        </ng-template>
        <ng-template appFallbackChainEditor="utilityFallback">
          @let chain = models.utilityFallbackChain();
          <openclaw-multi-select
            class="agent-utility-fallbacks"
            [label]="'modelProviders.defaults.utilityFallback' | t"
            [placeholder]="'agents.overview.addFallback' | t"
            [options]="chain.options"
            [value]="chain.value"
            [isExcluded]="chain.isExcluded"
            [valueKey]="chain.keyOf"
            [allowCustom]="chain.allowCustom"
            [disabled]="chain.disabled"
            (valueChange)="chain.change($event)"
            (opened)="page().overview.onModelCatalogOpen()"
          />
        </ng-template>
      </app-model-settings-rows>
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentModels {
  readonly page = input.required<AgentsPageView>();
  /** With the model that is shown for it. */
  readonly agent = input.required<AgentsPageAgent>();
  readonly configForm = input.required<Record<string, unknown> | null>();
  /** Null while the choice of models does not belong to the config. */
  readonly modelConfigForm = input.required<Record<string, unknown> | null>();

  protected readonly models = createAgentModelSettings(() => {
    const { access, config, overview } = this.page();
    return {
      ...overview,
      agent: this.agent(),
      configForm: this.configForm(),
      modelConfigForm: this.modelConfigForm(),
      canUpdate: access.canUpdateConfig && !config.configLoading && !config.configSaving,
    };
  });

  private readonly catalog = createSettledRead(() => this.page().readData().chatModelCatalogRead);
  protected readonly catalogStatus = computed(() => {
    const { error } = this.catalog();
    if (error === undefined) {
      return null;
    }
    const { modelCatalogGateway, modelCatalogHasSnapshot } = this.page().overview;
    return failPanelRefresh(
      { error: null, hasLoaded: modelCatalogHasSnapshot, stale: false, awaitingGateway: false },
      error,
      modelCatalogGateway,
    );
  });
}
