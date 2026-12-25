import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ControlUiSessionBranch } from "@openclaw-src/gateway/control-ui-contract.ts";
import { availableLinkPreviewReaders } from "@ui/app/link-reader-routing.ts";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { projectGateway } from "@ui/lib/reactive/application.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { sharedSessionPullRequestsProjection } from "@ui/lib/reactive/shared-application-projections.ts";
import {
  orderSessionPullRequests,
  sessionPullRequestStateIcons,
} from "@ui/lib/session-pull-request-presentation.ts";
import { sessionPullRequestsForGateway } from "@ui/lib/session-pull-requests.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { LinkHovercardProvider } from "../../../docks/link-reader/hovercard/link-hovercard-provider";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionGitDiff } from "../../../shared/session-view";
import { iconFor } from "../../../shared/ui/icons";
import { pullRequestPreview } from "./pull-request-preview";

registerEnglishCatalog(registerActivityEnglish);

type Branch = Pick<ControlUiSessionBranch, "branch" | "additions" | "deletions" | "changedFiles">;

/** The branch and the pull requests of a session, read again while the row is there. */
@Component({
  selector: "openclaw-activity-session-git",
  imports: [IconDirective, LinkHovercardProvider, SessionGitDiff, TranslatePipe],
  template: `
    @if (branch() || pullRequests().length) {
      <openclaw-link-reader-hovercard-provider
        [client]="connection().client"
        [readers]="linkReaders()"
        [agentId]="agentId() ?? ''"
        [sessionKey]="sessionKey()"
        [previewSeeds]="previews()"
      >
        <div class="activity-feed__git">
          @if (branch(); as current) {
            <span
              class="activity-feed__branch"
              [attr.title]="'activity.git.branchDiff' | t: { branch: current.branch }"
            >
              <span class="activity-feed__git-icon" aria-hidden="true"
                ><svg [appIcon]="icons.branch"></svg
              ></span>
              <span class="activity-feed__git-label">{{ current.branch }}</span>
              <app-session-git-diff classPrefix="activity-feed" [item]="current" />
              @if (files(); as text) {
                <span class="activity-feed__files">{{ text }}</span>
              }
            </span>
          }
          @for (request of pullRequests(); track request.value.url) {
            <a
              class="activity-feed__pr"
              target="_blank"
              rel="noopener noreferrer"
              [attr.data-state]="request.value.state"
              [href]="request.value.url"
              [attr.aria-label]="request.label"
            >
              <span class="activity-feed__git-icon" aria-hidden="true"
                ><svg [appIcon]="request.icon"></svg
              ></span>
              <span class="activity-feed__git-label"
                >{{ request.value.repo }}#{{ request.value.number }}</span
              >
              <app-session-git-diff classPrefix="activity-feed" [item]="request.value" />
            </a>
          }
          @if (stale()) {
            <span
              class="activity-feed__git-stale"
              role="img"
              [attr.aria-label]="'activity.git.stale' | t"
              [attr.title]="'activity.git.stale' | t"
              ><svg [appIcon]="icons.stale"></svg
            ></span>
          }
        </div>
      </openclaw-link-reader-hovercard-provider>
    }
  `,
  styleUrl: "../styles/git.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivitySessionGit {
  /** The key of the session among those of all agents. */
  readonly sessionKey = input<string>();
  readonly agentId = input<string>();
  /** Shown while the pull requests of the session are not known. */
  readonly fallbackBranch = input<string>();

  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  private readonly store = sessionPullRequestsForGateway(this.gateway);
  private readonly key = computed(() => this.sessionKey() ?? "");

  protected readonly icons = {
    branch: iconFor("gitBranch"),
    stale: iconFor("alertTriangle"),
  };

  protected readonly connection = computed(() => projectGateway(this.gateway).read().snapshot);
  protected readonly linkReaders = computed(() => availableLinkPreviewReaders(this.connection()));
  private readonly snapshot = computed(() =>
    sharedSessionPullRequestsProjection(this.store).read().get(this.key()),
  );
  protected readonly branch = computed((): Branch | undefined => {
    const current = this.snapshot();
    if (current?.pullRequests.some((pr) => pr.state === "open" || pr.state === "draft")) {
      return undefined;
    }
    const fallback = this.fallbackBranch();
    return (
      current?.branch ??
      (current?.pullRequests.length || !fallback ? undefined : { branch: fallback })
    );
  });
  protected readonly files = computed(() => {
    const count = this.branch()?.changedFiles;
    return count
      ? t(count === 1 ? "activity.git.filesOne" : "activity.git.files", {
          count: count.toLocaleString(),
        })
      : undefined;
  });
  protected readonly pullRequests = computed(() =>
    orderSessionPullRequests(this.snapshot()?.pullRequests ?? []).map((value) => ({
      value,
      icon: iconFor(sessionPullRequestStateIcons[value.state]),
      label: t("activity.git.pullRequest", {
        repository: `${value.owner}/${value.repo}`,
        number: String(value.number),
        title: value.title,
        state: t(`activity.git.${value.state}`),
      }),
    })),
  );
  protected readonly previews = computed(() =>
    this.pullRequests().map(({ value }) => pullRequestPreview(value)),
  );
  protected readonly stale = computed(
    () => this.snapshot()?.status !== "ready" || this.connection().phase !== "connected",
  );

  constructor() {
    effect((onCleanup) => {
      const token = {};
      this.store.watch(token, [this.key()], { foreground: true });
      onCleanup(() => this.store.unwatch(token));
    });
  }
}
