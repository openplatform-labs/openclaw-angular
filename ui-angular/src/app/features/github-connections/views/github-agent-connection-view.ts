import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  runInInjectionContext,
  type OnInit,
} from "@angular/core";
import type { ControlUiSettingId } from "@openclaw-src/shared/control-ui-settings/index.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import {
  createGitHubAgentConnection,
  type GitHubAgentConnection,
  type GitHubConnectionAgent,
  type GitHubConnections,
} from "../github-connections";
import { GitHubConnectionActions } from "./github-connection-actions";
import { GitHubConnectionError, GitHubConnectionSummaryLine } from "./github-connection-parts";
import { GitHubConnectionSetupView } from "./github-connection-setup-view";

/** The GitHub account of one agent. `connections` and the id of `agent` stay the same for its life. */
@Component({
  selector: "app-github-agent-connection",
  imports: [
    CdsButton,
    GitHubConnectionActions,
    GitHubConnectionError,
    GitHubConnectionSetupView,
    GitHubConnectionSummaryLine,
    SettingsRow,
    TranslatePipe,
  ],
  template: `
    <app-settings-row [setting]="setting()" [label]="row.name()">
      <app-github-connection-summary data-row-description [summary]="row.summary()" />
      <app-github-connection-actions [actions]="row.actions()" />
    </app-settings-row>
    @if (row.setup.open()) {
      <div class="settings-subrows" data-github-setup>
        <app-settings-row info [label]="row.setup.title()" [description]="row.setup.hint()" />
        <app-github-connection-setup [setup]="row.setup" />
        @if (row.setup.close(); as close) {
          <app-settings-row info>
            <cds-button size="sm" kind="ghost" (click)="close()">{{
              "common.close" | t
            }}</cds-button>
          </app-settings-row>
        }
      </div>
    }
    <app-github-connection-error [error]="row.error()" />
  `,
  host: {
    "data-github-connection": "agent",
    "[attr.data-agent-id]": "agent().id",
    "[style.display]": "'block'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubAgentConnectionView implements OnInit {
  readonly connections = input.required<GitHubConnections>();
  readonly agent = input.required<GitHubConnectionAgent>();

  protected readonly setting = computed(
    (): ControlUiSettingId => `profile.github.agents.${this.agent().id}`,
  );
  protected row!: GitHubAgentConnection;
  private readonly injector = inject(Injector);

  ngOnInit(): void {
    this.row = runInInjectionContext(this.injector, () =>
      createGitHubAgentConnection(this.connections(), this.agent),
    );
  }
}
