import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ControlUiSessionPullRequestSnapshot } from "@openclaw-src/gateway/control-ui-contract.ts";
import { formatGitHubItemReference } from "@ui/components/github-link-target.ts";
import { registerGitHubEnglish } from "@ui/i18n/locales/en-github.ts";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  displaySessionPullRequests,
  sessionPullRequestStateIcons,
  type SessionDisplayPullRequest,
} from "@ui/lib/session-pull-request-presentation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { iconFor } from "../../ui/icons";
import { SessionRunSpinner } from "../session-run-spinner";

registerEnglishCatalog(registerGitHubEnglish);

const MAX_VISIBLE_PULL_REQUESTS = 10;

/** The pull requests of a session, those that are open first. */
@Component({
  selector: "app-session-hovercard-pull-requests",
  imports: [IconDirective, SessionRunSpinner, TranslatePipe],
  template: `
    @if (requests().length > 0) {
      <div class="session-hovercard__pr-list">
        <div class="session-hovercard__section-title">
          {{ "sessionHovercard.pullRequests" | t }}
          <span class="session-hovercard__pr-count">{{ count() }}</span>
        </div>
        @for (request of rows(); track request.url) {
          <a
            class="session-hovercard__pr-row"
            target="_blank"
            rel="noopener noreferrer"
            [attr.data-state]="request.state"
            [attr.href]="request.url"
            [attr.aria-label]="request.label"
          >
            <span
              class="session-hovercard__pr-state-icon"
              role="img"
              [attr.data-checks]="request.checks?.state"
              [attr.aria-label]="request.stateLabel"
              [attr.title]="request.stateLabel"
            >
              <svg [appIcon]="request.icon"></svg>
            </span>
            <span class="session-hovercard__pr-title">{{ request.title }}</span>
            @switch (request.checks?.state) {
              @case ("failing") {
                <span class="session-hovercard__pr-checks">{{ request.failing }}</span>
              }
              @case ("pending") {
                <span class="session-run-spinner" aria-hidden="true"></span>
              }
              @default {
                <span class="session-hovercard__pr-number">#{{ request.number }}</span>
              }
            }
          </a>
        }
        @if (remaining() > 0) {
          <div class="session-hovercard__more">
            {{ "sessionHovercard.morePullRequests" | t: { count: "" + remaining() } }}
          </div>
        }
      </div>
    }
  `,
  styleUrl: "./styles/session-hovercard-pull-requests.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionHovercardPullRequests {
  readonly snapshot = input<ControlUiSessionPullRequestSnapshot>();

  protected readonly requests = computed(() => displaySessionPullRequests(this.snapshot()));
  protected readonly rows = computed(() =>
    this.requests()
      .slice(0, MAX_VISIBLE_PULL_REQUESTS)
      .map((request) => ({ ...request, ...present(request) })),
  );
  protected readonly count = computed(() => {
    const snapshot = this.snapshot();
    return (
      snapshot?.pullRequestCount ??
      Math.max(this.requests().length, snapshot?.taskPullRequestCount ?? 0)
    );
  });
  protected readonly remaining = computed(() => Math.max(0, this.count() - this.rows().length));
}

function present(request: SessionDisplayPullRequest) {
  const { additions, deletions, branch, checks, state, title } = request;
  const stateText = state
    ? t(`sessionHovercard.states.${state}`)
    : t("sessionHovercard.stateUnavailable");
  const checksText = checks && t(`sessionHovercard.checks.${checks.state}`);
  const link = t("chat.pullRequests.linkLabel", {
    reference: formatGitHubItemReference(request),
    title,
  });
  const details = [
    stateText,
    checksText,
    additions === undefined ? undefined : `+${formatNumber(additions)}`,
    deletions === undefined ? undefined : `−${formatNumber(deletions)}`,
    request.sourceSessionKey ? t("sessionHovercard.taskBranch", { branch }) : undefined,
  ].filter(Boolean);
  return {
    icon: iconFor(state ? sessionPullRequestStateIcons[state] : "gitPullRequest"),
    stateLabel: checksText ? `${stateText} · ${checksText}` : stateText,
    label: `${link}, ${details.join(", ")}`,
    failing: t("sessionHovercard.checks.failingCount", {
      count: String(Math.max(1, checks?.failed ?? 0)),
    }),
  };
}
