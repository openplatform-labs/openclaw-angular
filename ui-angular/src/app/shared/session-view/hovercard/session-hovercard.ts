import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ProgressCard } from "@openclaw/gateway-protocol";
import type { ControlUiSessionPullRequestSnapshot } from "@openclaw-src/gateway/control-ui-contract.ts";
import type { SidebarSessionHovercardRow } from "@ui/components/app-sidebar-session-types.ts";
import type { PersonActivityRouting } from "@ui/components/person-activity-link.ts";
import { formatSessionAge, sessionAttribution } from "@ui/components/session-hovercard.ts";
import { progressCardHeadsUp } from "@ui/components/session-progress-card.ts";
import { registerSessionProgressEnglish } from "@ui/i18n/locales/en-session-progress.ts";
import { i18nRevision, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { MarkdownStyles } from "../../content-views/markdown-styles";
import { iconFor } from "../../ui/icons";
import { ProgressCardMarkdown } from "../progress/progress-card-markdown";
import { SessionProgressStyles } from "../progress/progress-styles";
import { SessionGitDiff } from "../session-git-diff";
import { SessionRunSpinner } from "../session-run-spinner";
import {
  SessionHovercardAttribution,
  type SessionHovercardAvatarAuth,
} from "./session-hovercard-attribution";
import { SessionHovercardPullRequests } from "./session-hovercard-pull-requests";

registerEnglishCatalog(registerSessionProgressEnglish);

/** What the card shows. The inputs of SessionHovercard have the same names. */
export type SessionHovercardInput = {
  row?: SidebarSessionHovercardRow;
  /** The title that a link shows, when it is not that of the row. */
  title?: string;
  selfUserId?: string;
  avatarAuth?: SessionHovercardAvatarAuth;
  personActivity?: PersonActivityRouting;
  pullRequests?: ControlUiSessionPullRequestSnapshot;
  progressCard?: ProgressCard | null;
  connected?: boolean;
};

/**
 * A session at a glance: its title and people, where it works, what the agent does, and its pull
 * requests. It draws nothing when it knows nothing.
 */
@Component({
  selector: "app-session-hovercard",
  imports: [
    IconDirective,
    MarkdownStyles,
    ProgressCardMarkdown,
    SessionGitDiff,
    SessionHovercardAttribution,
    SessionHovercardPullRequests,
    SessionProgressStyles,
    SessionRunSpinner,
    TranslatePipe,
  ],
  templateUrl: "./session-hovercard.html",
  styleUrl: "./styles/session-hovercard.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionHovercard {
  readonly row = input<SidebarSessionHovercardRow>();
  readonly title = input<string>();
  readonly selfUserId = input<string>();
  readonly avatarAuth = input<SessionHovercardAvatarAuth>();
  readonly personActivity = input<PersonActivityRouting>();
  readonly pullRequests = input<ControlUiSessionPullRequestSnapshot>();
  readonly progressCard = input<ProgressCard | null>();
  readonly connected = input<boolean>();

  protected readonly iconFor = iconFor;
  protected readonly heading = computed(() => this.title() ?? this.row()?.label);
  protected readonly age = computed(() => {
    i18nRevision();
    const createdAt = this.row()?.createdAt;
    const text = formatSessionAge(createdAt, false);
    return text ? { text, title: formatSessionAge(createdAt, true) } : null;
  });

  protected readonly channel = computed(() => {
    const row = this.row();
    const channel = row?.channelPresentation;
    if (!channel) {
      return null;
    }
    const { kind, topicId, account } = channel;
    const details = [channel.conversation, channel.address].filter(
      (value): value is string => Boolean(value) && value !== row.label,
    );
    return {
      name: t("sessionHovercard.linkedChannel", { channel: channel.channelLabel }),
      kind: kind
        ? topicId
          ? t("sessionHovercard.topicNumber", { id: topicId })
          : t(`sessionHovercard.chatKinds.${kind}`)
        : null,
      details: [...new Set(details)],
      account: account ? t("sessionHovercard.viaAccount", { account }) : null,
    };
  });
  protected readonly hasChannelPeople = computed(() => {
    const row = this.row();
    return Boolean(row?.channelPresentation && sessionAttribution(row, this.selfUserId()));
  });

  private readonly branch = computed(() => this.pullRequests()?.branch);
  protected readonly location = computed(() => {
    const context = this.row()?.workContext;
    const project = context?.kind === "project" ? context : undefined;
    const name = context?.name ?? this.branch()?.repo;
    if (!name) {
      return null;
    }
    const branch = project?.branch ?? this.branch()?.branch;
    const kind = t(
      project ? "sessionHovercard.projectLabel" : "sessionHovercard.workspaceLabel",
    );
    const path = project?.cwd ?? context?.path;
    return {
      name,
      branch,
      label: [
        `${kind}: ${name}`,
        branch ? `${t("sessionHovercard.branchLabel")}: ${branch}` : "",
      ]
        .filter(Boolean)
        .join(", "),
      title: path ? `${kind}: ${path}` : null,
    };
  });
  /** The size of the change is part of a pull request as soon as there is one. */
  protected readonly changes = computed(() =>
    this.pullRequests()?.pullRequests.length ? undefined : this.branch(),
  );
  protected readonly placement = computed(() => {
    const { placementProviderId: providerId, placementProfileId: profileId } = this.row() ?? {};
    return providerId && profileId
      ? {
          label: `${providerId} · ${profileId}`,
          title: t("sessionHovercard.runsOn", { providerId, profileId }),
        }
      : null;
  });
  protected readonly hasContext = computed(() =>
    Boolean(this.row()?.workContext || this.branch() || this.placement()),
  );

  protected readonly commentary = computed(() => this.progressCard()?.markdown?.trim());
  protected readonly plan = computed(() => {
    const row = this.row();
    const online = this.connected() !== false;
    const headsUp = progressCardHeadsUp(
      this.progressCard(),
      row?.status,
      row?.startedAt,
      online && (row?.gatewayHasActiveRun ?? row?.hasActiveRun) === true,
      online && row?.hasActiveSubagentRun === true,
      row?.endedAt,
    );
    if (!headsUp) {
      return null;
    }
    const { status, step } = headsUp;
    const running = status === "in_progress";
    return {
      ...headsUp,
      running,
      label: t("sessionProgressCard.stepLabel", {
        status: t(
          running
            ? "sessionProgressCard.status.inProgress"
            : status === "paused"
              ? "sessionProgressCard.status.paused"
              : "sessionProgressCard.status.pending",
        ),
        step,
      }),
    };
  });

  protected readonly hasPullRequests = computed(() => {
    const snapshot = this.pullRequests();
    return Boolean(
      snapshot &&
      (snapshot.pullRequests.length > 0 ||
        (snapshot.taskPullRequests?.length ?? 0) > 0 ||
        snapshot.status !== "ready"),
    );
  });
  protected readonly pullRequestNotice = computed(() => {
    const status = this.pullRequests()?.status;
    return status === "ready"
      ? null
      : status === "rate-limited"
        ? ("chat.pullRequests.rateLimited" as const)
        : ("chat.pullRequests.unavailable" as const);
  });
  protected readonly shown = computed(() =>
    Boolean(
      this.title() ||
      this.row() ||
      this.hasContext() ||
      this.hasPullRequests() ||
      this.progressCard(),
    ),
  );
}
