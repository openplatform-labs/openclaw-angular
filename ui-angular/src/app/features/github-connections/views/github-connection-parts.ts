import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsStatus, SettingsValue } from "../../../shared/settings-kit/settings-status";
import type { GitHubConnectionSummary } from "../github-connections";
import type { GitHubProperty } from "../github-identity-status";

/** State, account name and use of a connection, in the place of a row's description. */
@Component({
  selector: "app-github-connection-summary",
  imports: [SettingsStatus],
  template: `
    <app-settings-status [kind]="summary().status.kind" [label]="summary().status.label" />
    @if (summary().login; as login) {
      <span class="github-connection__login">&#64;{{ login }}</span>
    }
    @if (summary().use; as use) {
      <span>{{ use }}</span>
    }
  `,
  host: { class: "settings-row__meta" },
  styleUrl: "./github-connections.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubConnectionSummaryLine {
  readonly summary = input.required<GitHubConnectionSummary>();
}

/** What is known about an account, one row each. */
@Component({
  selector: "app-github-details",
  imports: [SettingsRow, SettingsValue],
  template: `
    @for (detail of details(); track detail.label) {
      <app-settings-row info [label]="detail.label">
        <app-settings-value [value]="detail.value" />
      </app-settings-row>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubDetailRows {
  readonly details = input.required<readonly GitHubProperty[]>();
}

/** The failure of a read or a change, below the rows it belongs to. */
@Component({
  selector: "app-github-connection-error",
  imports: [RetryAction, SettingsRow, TranslatePipe],
  template: `
    @if (error(); as message) {
      <app-settings-row info [label]="'agentTools.githubErrorTitle' | t">
        <span data-row-description role="alert">{{ message }}</span>
        @if (retry(); as action) {
          <app-retry-action [disabled]="action.disabled" (retry)="action.run()" />
        }
      </app-settings-row>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubConnectionError {
  readonly error = input.required<string | null>();
  readonly retry = input<{ disabled: boolean; run: () => void }>();
}
