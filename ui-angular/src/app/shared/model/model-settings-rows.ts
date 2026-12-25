import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  Directive,
  inject,
  input,
  TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createSettingsTargetReveal } from "../../core/adapters/settings-target";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import {
  createModelSettingsRows,
  type ModelSettingsInput,
} from "../../pages/model-providers/state/model-settings-rows";
import { SettingsNavRow } from "../settings-kit/settings-nav-row";
import { SettingsRow } from "../settings-kit/settings-row";
import { SettingsSegmented } from "../settings-kit/settings-segmented";
import { FallbackModelRow } from "./fallback-model-row";
import { ModelParamsPicker } from "./model-params-picker";
import { ModelSettingTitle } from "./model-setting-title";

export type { ModelSettingsInput };
export type ModelSettingsScope = "agent" | "model-providers";
export type FallbackChain = "fallback" | "utilityFallback";

const DEFAULTS = {
  primary: "agents.defaults.model.primary",
  thinking: "agents.defaults.thinkingDefault",
  speed: "agents.defaults.fastModeDefault",
  more: "modelProviders.moreSettings",
  fallback: "agents.defaults.model.fallbacks",
  subagent: "agents.defaults.subagents.model",
  utility: "agents.defaults.utilityModel.primary",
  utilityFallback: "agents.defaults.utilityModel.fallbacks",
  decision: "agents.defaults.decisionModel",
} as const;
const AGENT = {
  primary: "agent.model.primary",
  thinking: "agent.thinkingDefault",
  speed: "agent.fastModeDefault",
  more: "agentsPage.moreModels",
  fallback: "agent.model.fallbacks",
  subagent: "agent.subagents.model",
  utility: "agent.utilityModel.primary",
  utilityFallback: "agent.utilityModel.fallbacks",
  decision: "agent.decisionModel",
} as const;

/** An editor for all fallbacks of a row: `<ng-template appFallbackChainEditor="fallback">`. */
@Directive({ selector: "ng-template[appFallbackChainEditor]" })
export class FallbackChainEditor {
  readonly appFallbackChainEditor = input.required<FallbackChain>();
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * The model settings that an agent and the defaults have in common, as rows for a settings section:
 *
 *     <app-model-settings-rows scope="agent" [settings]="settings()">
 *       <span data-primary-description>…</span>
 *       <ng-template appFallbackChainEditor="fallback">…</ng-template>
 *       <app-inline-alert data-settings-message>…</app-inline-alert>
 *     </app-model-settings-rows>
 */
@Component({
  selector: "app-model-settings-rows",
  imports: [
    FallbackModelRow,
    ModelParamsPicker,
    ModelSettingTitle,
    SettingsNavRow,
    SettingsRow,
    SettingsSegmented,
    TranslatePipe,
  ],
  templateUrl: "./model-settings-rows.html",
  styles: `
    app-model-settings-rows {
      display: block;
      min-width: 0;
    }

    /* All controls are equally wide, so that a longer model name moves nothing. */
    @media not all and (max-width: 640px) {
      app-model-settings-rows
        .settings-row:not(.settings-row--nav)
        > .settings-row__control:not(:empty) {
        flex: 0 1 auto;
        width: 340px;
      }
    }

    app-model-settings-rows > [data-settings-message] {
      display: block;
      margin: var(--space-2) var(--space-4) var(--space-4);
    }

    app-model-settings-rows app-settings-segmented {
      width: 100%;
    }

    app-model-settings-rows
      .settings-row--nav[aria-expanded="true"]
      > .settings-row__control
      > .settings-row__chevron {
      rotate: 90deg;
    }
  `,
  // The rows belong to the settings kit, which pages restyle by class name.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelSettingsRows {
  readonly scope = input.required<ModelSettingsScope>();
  readonly settings = input.required<ModelSettingsInput>();

  private readonly revealed = {
    agent: createSettingsTargetReveal(AGENT.more),
    "model-providers": createSettingsTargetReveal(DEFAULTS.more),
  };
  protected readonly rows = createModelSettingsRows(this.settings, {
    revealed: () => this.revealed[this.scope()](),
  });
  protected readonly ids = computed(() => (this.scope() === "agent" ? AGENT : DEFAULTS));

  private readonly editors = contentChildren(FallbackChainEditor);

  protected readonly help = computed(() => {
    const agent = this.scope() === "agent";
    const inherit = "agents.overview.inheritBehaviorHelp";
    return {
      thinking: [
        t("modelProviders.defaults.thinkingHelp"),
        t(agent ? inherit : "modelProviders.defaults.thinkingDefaultHelp"),
      ],
      speed: [
        t("modelProviders.defaults.fastModeHelp"),
        t(agent ? inherit : "modelProviders.defaults.fastModeDefaultHelp"),
      ],
      subagent: agent
        ? [t("agents.overview.subagentModelHelp"), t("agents.overview.subagentWithoutDefault")]
        : [
            t("modelProviders.defaults.subagentHelpPurpose"),
            t("modelProviders.defaults.subagentHelpInherit"),
          ],
      utility: [
        t(
          agent ? "agents.overview.utilityModelHelp" : "modelProviders.defaults.utilityHelpPurpose",
        ),
        t("modelProviders.defaults.utilityHelpAutomatic"),
      ],
      decision: [
        t(agent ? "chat.modelControls.decisionAgentHelp" : "chat.modelControls.decisionHelp"),
      ],
    };
  });

  protected editor(chain: FallbackChain): TemplateRef<unknown> | undefined {
    return this.editors().find((editor) => editor.appFallbackChainEditor() === chain)?.template;
  }
}
