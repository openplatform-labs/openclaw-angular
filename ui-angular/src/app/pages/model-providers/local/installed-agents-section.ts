import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import terminal from "@carbon/icons/es/terminal/20.js";
import { hasProviderBrandIcon } from "@ui/components/provider-icon-data.ts";
import type { ModelProviderRowMessage } from "@ui/pages/model-providers/config-mutation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { DocsLink } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { WizardDialog } from "../../../shared/step-dialog/wizard-dialog";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import type { InstalledAgents } from "../state/installed-agents";

const SETUP_DOCS = "https://docs.openclaw.ai/tools/acp-agents-setup#set-up-a-coding-app";

/** The coding apps on the computer that runs the gateway. */
@Component({
  selector: "app-installed-agents-section",
  imports: [
    Button,
    DocsLink,
    IconDirective,
    InlineAlert,
    ProviderIcon,
    RefreshButton,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    SettingsToggleRow,
    TranslatePipe,
    WizardDialog,
  ],
  templateUrl: "./installed-agents-section.html",
  host: { class: "model-providers__installed-agents" },
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .blocked {
      display: block;
    }

    .icon {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 26px;
      height: 26px;
      color: var(--muted);
    }

    /* The same height with and without a hint. */
    .state {
      display: block;
      min-block-size: 2.9em;
    }

    .hint {
      display: block;
    }

    .message {
      margin: 0 var(--space-4) var(--space-3);
    }

    .error {
      color: var(--cds-text-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstalledAgentsSection {
  readonly agents = input.required<InstalledAgents>();

  protected readonly terminal = terminal;
  protected readonly setupDocs = SETUP_DOCS;
  protected readonly state = computed(() => this.agents().state(), { equal: () => false });
  protected readonly hasBrand = hasProviderBrandIcon;

  protected readonly rows = computed(() =>
    this.state().rows.map((row) => ({
      ...row,
      setting: `modelProviders.installedAgents.${row.agent.id}` as const,
      accept: (enabled: boolean) => this.agents().setEnabled(row.agent.id, enabled),
    })),
  );

  protected tone({ kind }: ModelProviderRowMessage) {
    return kind === "error" ? "danger" : kind === "warning" ? "warning" : "success";
  }
}
