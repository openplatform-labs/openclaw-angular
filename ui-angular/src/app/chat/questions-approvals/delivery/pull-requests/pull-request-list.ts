import { computed, untracked, type Signal } from "@angular/core";
import type {
  ControlUiSessionBranch,
  ControlUiSessionPullRequest,
} from "@openclaw-src/gateway/control-ui-contract.js";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  sessionPullRequestStateIcons,
  type SessionDisplayPullRequest,
} from "@ui/lib/session-pull-request-presentation.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import {
  chatPullRequestRows,
  type PullRequestRowEntry,
} from "@ui/pages/chat/components/chat-pull-request-rows.ts";
import {
  hasChatPullRequests,
  retainedPublication,
  showWorkRow,
} from "@ui/pages/chat/components/chat-pull-requests.ts";
import type { IconName } from "../../../../shared/ui/icons";
import {
  checksStateLabel,
  pullRequestStateLabel,
  resolveGitDiff,
  resolveStatusWarning,
  type GitDiffView,
  type PullRequestsStatus,
} from "./pull-request-presentation";

/** `ChatPullRequestsProps` of ui/src. `ChatFooter.pullRequests` has it for the conversation. */
export interface PullRequestListProps {
  readonly pullRequests: readonly SessionDisplayPullRequest[];
  readonly gateway?: ApplicationGateway;
  readonly sessionKey?: string;
  readonly sessionId?: string;
  readonly presented?: PresentationValue;
  /** The surface around the list was closed. */
  readonly dismissed?: boolean;
  readonly branch?: ControlUiSessionBranch;
  readonly branchDismissed?: boolean;
  readonly status: PullRequestsStatus;
  readonly onDismiss: (
    pullRequest: Pick<ControlUiSessionPullRequest, "owner" | "repo" | "number">,
  ) => void;
  readonly onDismissBranch?: (branch: ControlUiSessionBranch) => void;
  readonly onOpenSessionDiff?: () => void;
  readonly publication?: GitHubPublicationView;
  readonly compact?: boolean;
  readonly publishedOnly?: boolean;
}

export interface DismissView {
  readonly label: string;
  readonly disabled: boolean;
}

/** The work of the session that has no pull request yet, or whose publication is under way. */
export interface PullRequestWorkRow {
  readonly state: "published" | "branch" | "publication";
  readonly icon: IconName;
  readonly repository: string;
  readonly branch: string | undefined;
  readonly diff: GitDiffView | undefined;
  /** For the tooltip of the warning. */
  readonly warning: string | undefined;
  /** Without a publication of OpenClaw: the page of GitHub that creates the pull request. */
  readonly create:
    { readonly href: string; readonly text: string; readonly label: string } | undefined;
  /** Show its controls and details in this row: `createPublicationControls`. */
  readonly publication: GitHubPublicationView | undefined;
  readonly dismiss: DismissView | undefined;
}

export interface PullRequestRow {
  /** Identifies the row. */
  readonly url: string;
  readonly reference: string;
  readonly branch: string;
  /** "published": known only from the publication of a task. */
  readonly state: ControlUiSessionPullRequest["state"] | "published";
  readonly icon: IconName;
  readonly linkLabel: string;
  /** In the compact list, in place of the reference and the branch. */
  readonly title: string;
  /** On the icon in the compact list. */
  readonly badge: "failed" | "running" | "passed" | undefined;
  /** With all of its facts. Undefined for a row that has only a link. */
  readonly pullRequest: ControlUiSessionPullRequest | undefined;
  /** The checks belong to the checkout of this session. */
  readonly inspectable: boolean;
  readonly diff: GitDiffView | undefined;
  readonly checks: { readonly state: string; readonly label: string } | undefined;
  /** Not for an open pull request. */
  readonly stateLabel: string | undefined;
  readonly warning: string | undefined;
  readonly menuLabel: string;
  readonly dismiss: DismissView;
}

export interface PullRequestListView {
  /** For the two polite live regions. The rows themselves are not announced. */
  readonly announcement: string | undefined;
  readonly checksAnnouncement: string | undefined;
  /** Stands alone when it is there. */
  readonly work: PullRequestWorkRow | undefined;
  readonly rows: readonly PullRequestRow[];
  /** A publication that needs attention below the rows. */
  readonly recovery:
    | {
        readonly publication: GitHubPublicationView;
        /** A failure is history: closed, below this summary. */
        readonly summary: string | undefined;
        readonly showsAction: boolean;
      }
    | undefined;
}

export interface PullRequestList {
  /** Null: there is nothing to show. */
  readonly view: Signal<PullRequestListView | null>;
  dismiss(url: string): void;
  dismissBranch(): void;
}

const verified = (
  request: SessionDisplayPullRequest | undefined,
): ControlUiSessionPullRequest | undefined => (request?.state === undefined ? undefined : request);

/** The rules of ui/src name each of these, also when it is absent. */
export const rowSources = (props: PullRequestListProps) => ({
  pullRequests: props.pullRequests,
  publication: props.publication,
  publishedOnly: props.publishedOnly,
  branch: props.branch,
  branchDismissed: props.branchDismissed,
});

const publishedResult = (publication: GitHubPublicationView | undefined) =>
  publication?.result?.status === "published" ? publication.result : undefined;

function workRow(props: PullRequestListProps): PullRequestWorkRow {
  const { publication } = props;
  const branch = props.publishedOnly || props.branchDismissed ? undefined : props.branch;
  const published = branch ? undefined : publishedResult(publication);
  return {
    state: published ? "published" : branch ? "branch" : "publication",
    icon: branch ? "gitBranch" : "gitPullRequest",
    repository: published?.repository ?? branch?.repo ?? t("chat.pullRequests.publishPr"),
    branch: published?.branch ?? branch?.branch,
    diff: branch && resolveGitDiff(branch),
    warning: resolveStatusWarning(props.status)?.text,
    create:
      !publication && branch?.createUrl
        ? {
            href: branch.createUrl,
            text: t("chat.pullRequests.createPr"),
            label: t("chat.pullRequests.createPrLabel", {
              label: t("chat.pullRequests.createPr"),
              branch: branch.branch,
            }),
          }
        : undefined,
    publication,
    dismiss:
      branch && props.onDismissBranch
        ? {
            label: t("chat.pullRequests.dismissBranch", { branch: branch.branch }),
            disabled: publication ? publication.activity !== null : false,
          }
        : undefined,
  };
}

function badge(props: PullRequestListProps, request: ControlUiSessionPullRequest | undefined) {
  const checks = request?.checks;
  if (props.status !== "ready" || !checks) {
    return undefined;
  }
  return checks.failed > 0
    ? "failed"
    : checks.running > 0
      ? "running"
      : checks.passed > 0
        ? "passed"
        : undefined;
}

function pullRequestRow(props: PullRequestListProps, entry: PullRequestRowEntry): PullRequestRow {
  const { reference, request, url, branch } = entry;
  const pullRequest = verified(request);
  const isPublished = publishedResult(props.publication)?.url === url;
  return {
    url,
    reference,
    branch,
    state: pullRequest?.state ?? "published",
    icon: pullRequest ? sessionPullRequestStateIcons[pullRequest.state] : "gitPullRequest",
    linkLabel: pullRequest
      ? t("chat.pullRequests.linkLabel", { reference, title: pullRequest.title })
      : `${t("chat.pullRequests.openPublishedPr")}: ${reference} · ${branch}`,
    title: request?.title ?? `${reference} · ${branch}`,
    badge: badge(props, pullRequest),
    pullRequest,
    inspectable: Boolean(pullRequest) && !request?.taskOnly,
    diff: pullRequest && resolveGitDiff(pullRequest),
    checks:
      pullRequest && !request?.taskOnly
        ? {
            state: pullRequest.checks?.state ?? "none",
            label: pullRequest.checks
              ? checksStateLabel(pullRequest.checks.state)
              : t("chat.pullRequests.ciMonitoring"),
          }
        : undefined,
    stateLabel:
      pullRequest && pullRequest.state !== "open"
        ? pullRequestStateLabel(pullRequest.state)
        : undefined,
    // A merged pull request does not change any more, so only a failed read matters.
    warning:
      pullRequest && (pullRequest.state !== "merged" || props.status === "unavailable")
        ? resolveStatusWarning(props.status)?.text
        : undefined,
    menuLabel: t("chat.pullRequests.actions", { reference }),
    dismiss: {
      label: t("chat.pullRequests.dismiss", { reference }),
      disabled: isPublished && props.publication?.activity !== null,
    },
  };
}

function checksAnnouncement(entries: readonly PullRequestRowEntry[]): string | undefined {
  const parts = entries
    .toSorted((left, right) => left.url.localeCompare(right.url))
    .flatMap(({ reference, request }) =>
      request?.checks
        ? [
            t("chat.pullRequests.ciSummaryItem", {
              reference,
              state: checksStateLabel(request.checks.state),
              passed: String(request.checks.passed),
              failed: String(request.checks.failed),
              running: String(request.checks.running),
              skipped: String(request.checks.skipped),
            }),
          ]
        : [],
    );
  return parts.length === 0
    ? undefined
    : t(parts.length === 1 ? "chat.pullRequests.ciSummaryOne" : "chat.pullRequests.ciSummaryMany", {
        count: String(parts.length),
        parts: parts.join("; "),
      });
}

/**
 * The pull requests of a session, and the branch that could become one. Which rows the user hid is
 * in `PaneRepository`. Port of ui/src/pages/chat/components/chat-pull-requests-content.tsx.
 */
export function createPullRequestList(props: Signal<PullRequestListProps>): PullRequestList {
  const entries = computed(() => chatPullRequestRows(rowSources(props())));
  return {
    view: computed(() => {
      const current = props();
      if (!hasChatPullRequests(rowSources(current))) {
        return null;
      }
      const rows = entries();
      const work = !current.publishedOnly && showWorkRow(rowSources(current));
      const { publication } = current;
      const recovery =
        !work &&
        !current.publishedOnly &&
        publication &&
        retainedPublication(publication) &&
        (!publishedResult(publication) || publication.error)
          ? publication
          : undefined;
      return {
        announcement:
          rows.length > 0
            ? t(rows.length === 1 ? "chat.pullRequests.countOne" : "chat.pullRequests.countMany", {
                count: String(rows.length),
              })
            : undefined,
        checksAnnouncement: checksAnnouncement(rows),
        work: work ? workRow(current) : undefined,
        rows: work ? [] : rows.map((entry) => pullRequestRow(current, entry)),
        recovery: recovery && {
          publication: recovery,
          summary:
            recovery.result?.status === "failed" ? t("githubPublication.failedAttempt") : undefined,
          showsAction: recovery.result?.status !== "published",
        },
      };
    }),
    dismiss(url) {
      untracked(() => {
        const { publication, onDismiss } = props();
        const entry = entries().find((candidate) => candidate.url === url);
        const isPublished = publishedResult(publication)?.url === url;
        if (!entry || (isPublished && publication?.activity !== null)) {
          return;
        }
        if (isPublished) {
          void publication?.onNewAction?.();
        }
        if (entry.request) {
          onDismiss(entry.request);
        }
      });
    },
    dismissBranch() {
      const { branch, onDismissBranch, publication } = untracked(props);
      if (branch && !(publication && publication.activity !== null)) {
        onDismissBranch?.(branch);
      }
    },
  };
}
