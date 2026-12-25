import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Injector,
  input,
  output,
  runInInjectionContext,
  type OnInit,
} from "@angular/core";
import { registerGitHubConnectionsEnglish } from "@ui/i18n/locales/en-github-connections.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { GitHubIdentityView } from "../../../pages/agents/state/github-identity-view";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsDetailsRow } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { createGitHubIdentitySection } from "../github-identity-section";
import { GitHubConnectionError, GitHubDetailRows } from "./github-connection-parts";

registerEnglishCatalog(registerGitHubConnectionsEnglish);

/**
 * The account that one agent uses. `identity` stays the same for its life. Its owner keeps it in
 * step with the agent, and shows the profile page on `(openConnections)`.
 */
@Component({
  selector: "openclaw-github-identity",
  imports: [
    CdsButton,
    GitHubConnectionError,
    GitHubDetailRows,
    SettingsDetailsRow,
    SettingsSection,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    <app-settings-section
      [heading]="'githubConnections.agentTitle' | t"
      [description]="'githubConnections.agentDescription' | t"
    >
      @if (section.verify(); as verify) {
        <cds-button
          data-section-action
          size="sm"
          kind="tertiary"
          [disabled]="verify.disabled"
          (click)="verify.run()"
          >{{ "agentTools.githubVerify" | t }}</cds-button
        >
      }
      <app-settings-details-row
        info
        [label]="section.account() ?? ''"
        [description]="section.use()"
        [detailsLabel]="'githubConnections.details' | t"
        [hasDetails]="section.details().length > 0"
      >
        @if (!section.account()) {
          <app-settings-status
            data-row-label
            [kind]="section.health().kind"
            [label]="section.health().label"
          />
        } @else {
          <app-settings-status
            data-row-control
            [kind]="section.health().kind"
            [label]="section.health().label"
          />
        }
        <cds-button data-row-control size="sm" kind="tertiary" (click)="openConnections.emit()">{{
          "githubConnections.manageCommon" | t
        }}</cds-button>
        <app-github-details [details]="section.details()" />
      </app-settings-details-row>
      <app-github-connection-error [error]="section.error()" />
    </app-settings-section>
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubIdentitySection implements OnInit {
  readonly identity = input.required<GitHubIdentityView>();
  readonly openConnections = output();

  protected section!: ReturnType<typeof createGitHubIdentitySection>;
  private readonly injector = inject(Injector);

  ngOnInit(): void {
    this.section = runInInjectionContext(this.injector, () =>
      createGitHubIdentitySection(this.identity()),
    );
  }
}
