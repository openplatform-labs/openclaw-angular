import { ChangeDetectionStrategy, Component, inject, linkedSignal } from "@angular/core";
import { registerGitHubConnectionsEnglish } from "@ui/i18n/locales/en-github-connections.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { PROFILE_SETTINGS_TARGET_IDS } from "@ui/pages/config/settings-targets.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsDetailsRow } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSectionHelp } from "../../../shared/settings-kit/settings-section-help";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { createGitHubConnections } from "../github-connections";
import { GitHubAgentConnectionView } from "./github-agent-connection-view";
import { GitHubConnectionActions } from "./github-connection-actions";
import {
  GitHubConnectionError,
  GitHubConnectionSummaryLine,
  GitHubDetailRows,
} from "./github-connection-parts";
import { GitHubConnectionSetupView } from "./github-connection-setup-view";

registerEnglishCatalog(registerGitHubConnectionsEnglish);

/**
 * "My GitHub" and the GitHub accounts of the agents, for the profile page:
 *
 *     <openclaw-github-connections />
 *
 * It needs nothing from the page, reads the accounts itself, and ends its requests when it goes.
 */
@Component({
  selector: "openclaw-github-connections",
  imports: [
    CdsButton,
    GitHubAgentConnectionView,
    GitHubConnectionActions,
    GitHubConnectionError,
    GitHubConnectionSetupView,
    GitHubConnectionSummaryLine,
    GitHubDetailRows,
    SettingsDetailsRow,
    SettingsRow,
    SettingsSection,
    SettingsSectionHelp,
    SettingsToggleRow,
    SettingsValue,
    TranslatePipe,
  ],
  templateUrl: "./github-connections-view.html",
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubConnectionsView {
  protected readonly targetId = PROFILE_SETTINGS_TARGET_IDS.githubConnections;
  protected readonly connections = createGitHubConnections(inject(APPLICATION_CONTEXT));
  protected readonly personal = this.connections.personal;
  protected readonly system = this.connections.system;
  protected readonly publishing = linkedSignal<
    ReturnType<typeof this.personal.conversationalPublishing>,
    boolean
  >({
    source: this.personal.conversationalPublishing,
    // The choice stays visible while it is saved. Afterwards the account decides.
    computation: (state, previous) =>
      state?.disabled && previous ? previous.value : (state?.checked ?? false),
  });
  protected readonly publish = (enabled: boolean): boolean => {
    this.personal.conversationalPublishing()?.change(enabled);
    return this.personal.conversationalPublishing()?.disabled === true;
  };
}
