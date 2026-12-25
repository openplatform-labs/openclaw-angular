import { computed, untracked, type Signal } from "@angular/core";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  sessionPullRequestStateIcons,
  type SessionDisplayPullRequest,
} from "@ui/lib/session-pull-request-presentation.ts";
import { showToast } from "@ui/lib/toast.ts";
import { chatPullRequestId } from "@ui/pages/chat/components/chat-pull-requests.ts";
import type { IconName } from "../../../../shared/ui/icons";
import { createPullRequestCopy } from "./pull-request-copy";
import {
  pullRequestStateLabel,
  resolveCheckCounts,
  resolveGitDiff,
  type CheckCount,
  type GitDiffView,
  type PullRequestsStatus,
} from "./pull-request-presentation";

registerEnglishCatalog(registerChatDetailsEnglish);

const LOCALE = "en-US";

export interface PullRequestRecoveryProps {
  readonly status: PullRequestsStatus;
  /** Something was read before, and is still shown. */
  readonly hasSnapshot: boolean;
  readonly retrying: boolean;
}

export interface PullRequestRecoveryView {
  readonly title: string;
  /** With the large icon, when nothing is shown below. */
  readonly hint: string | undefined;
  readonly retry: { readonly label: string; readonly busy: boolean };
}

/** Undefined while GitHub answers. */
export function resolvePullRequestRecovery(
  { status, hasSnapshot, retrying }: PullRequestRecoveryProps,
  collection = false,
): PullRequestRecoveryView | undefined {
  if (status === "ready") {
    return undefined;
  }
  return {
    title: t(
      hasSnapshot
        ? collection
          ? "chat.pullRequests.couldNotUpdateMany"
          : "chat.pullRequests.couldNotUpdate"
        : collection
          ? "chat.pullRequests.couldNotLoadMany"
          : "chat.pullRequests.couldNotLoad",
    ),
    hint: hasSnapshot ? undefined : t("chat.pullRequests.tryAgain"),
    retry: { label: t("chat.pullRequests.retry"), busy: retrying },
  };
}

export interface MobilePullRequestRow {
  readonly id: string;
  readonly title: string;
  readonly repository: string;
  readonly number: string;
  readonly diff: GitDiffView | undefined;
  readonly icon: IconName;
  /** Opens its page. Undefined: only `href` is known, for a link to GitHub. */
  readonly pullRequest: ControlUiSessionPullRequest | undefined;
  readonly href: string;
}

export interface PullRequestCollectionView {
  readonly recovery: PullRequestRecoveryView | undefined;
  readonly rows: readonly MobilePullRequestRow[];
  readonly empty: { readonly heading: string; readonly description: string } | undefined;
}

/** The list of a phone. */
export function resolvePullRequestCollection(
  props: PullRequestRecoveryProps & {
    readonly pullRequests: readonly SessionDisplayPullRequest[];
  },
): PullRequestCollectionView {
  const { hasSnapshot, pullRequests } = props;
  return {
    recovery: resolvePullRequestRecovery(props, true),
    rows: hasSnapshot
      ? pullRequests.map((request) => ({
          id: chatPullRequestId(request),
          title: request.title,
          repository: request.repo,
          number: `#${request.number}`,
          diff: resolveGitDiff(request, LOCALE),
          icon: request.state ? sessionPullRequestStateIcons[request.state] : "gitPullRequest",
          pullRequest: request.state === undefined ? undefined : request,
          href: request.url,
        }))
      : [],
    empty:
      hasSnapshot && pullRequests.length === 0
        ? {
            heading: t("chat.sessionDetails.pullRequests"),
            description: t("chat.pullRequests.empty"),
          }
        : undefined,
  };
}

export interface PullRequestDetailProps extends PullRequestRecoveryProps {
  readonly pullRequest?: ControlUiSessionPullRequest;
  readonly dismissDisabled?: boolean;
  readonly onDismiss: (pullRequest: ControlUiSessionPullRequest) => void;
}

export interface PullRequestDetailView {
  readonly label: string;
  readonly repository: string;
  readonly number: string;
  readonly state: {
    readonly value: ControlUiSessionPullRequest["state"];
    readonly label: string;
    readonly icon: IconName;
  };
  readonly branch: string;
  readonly changedFiles: string | undefined;
  readonly diff: GitDiffView | undefined;
  readonly author: { readonly name: string; readonly initials: string } | undefined;
  readonly checks:
    | {
        readonly title: string;
        readonly counts: readonly CheckCount[];
        readonly link: { readonly label: string; readonly href: string } | undefined;
      }
    | undefined;
  /** The items that open the pages with the checks and the automations. */
  readonly checksLabel: string;
  readonly monitoringLabel: string;
  readonly github: { readonly label: string; readonly href: string };
  readonly copy: {
    readonly label: string;
    readonly disabled: boolean;
    readonly error: string | undefined;
  };
  readonly hide: { readonly label: string; readonly disabled: boolean };
}

export interface PullRequestDetail {
  readonly recovery: Signal<PullRequestRecoveryView | undefined>;
  readonly view: Signal<PullRequestDetailView | undefined>;
  copy(): void;
  hide(): void;
}

/**
 * The page of one pull request on a phone. Its pages for the checks and the automations use
 * `createCiDetails` and `createCiAutomation`. Port of
 * ui/src/pages/chat/components/chat-pull-request-mobile.tsx.
 */
export function createPullRequestDetail(props: Signal<PullRequestDetailProps>): PullRequestDetail {
  const shown = computed(() => (props().hasSnapshot ? props().pullRequest : undefined));
  const clipboard = createPullRequestCopy({
    url: () => props().pullRequest?.url,
    presented: () => props().hasSnapshot,
    onCopied: () => showToast({ severity: "success", message: t("chat.pullRequests.linkCopied") }),
  });
  return {
    recovery: computed(() => resolvePullRequestRecovery(props())),
    view: computed((): PullRequestDetailView | undefined => {
      const pullRequest = shown();
      if (!pullRequest) {
        return undefined;
      }
      const { state, checksUrl, changedFiles, author } = pullRequest;
      const counts = resolveCheckCounts(pullRequest.checks);
      return {
        label: t("chat.pullRequests.details"),
        repository: `${pullRequest.owner}/${pullRequest.repo}`,
        number: `#${pullRequest.number}`,
        state: {
          value: state,
          label: pullRequestStateLabel(state),
          icon: sessionPullRequestStateIcons[state],
        },
        branch: pullRequest.branch,
        changedFiles:
          changedFiles === undefined
            ? undefined
            : t("chat.pullRequests.changedFiles", { count: String(changedFiles) }),
        diff: resolveGitDiff(pullRequest, LOCALE),
        author: author && {
          name: `@${author.login}`,
          initials: author.login.slice(0, 2).toUpperCase(),
        },
        checks:
          checksUrl || counts.length > 0
            ? {
                title: t("chat.pullRequests.checksTitle"),
                counts,
                link: checksUrl
                  ? { label: t("chat.pullRequests.viewChecks"), href: checksUrl }
                  : undefined,
              }
            : undefined,
        checksLabel: t("chat.pullRequests.checksTitle"),
        monitoringLabel: t("chat.pullRequests.ciMonitoring"),
        github: { label: t("chat.pullRequests.openGitHub"), href: pullRequest.url },
        copy: {
          label: t("chat.pullRequests.copyLink"),
          disabled: clipboard.copying(),
          error: clipboard.failed() ? t("chat.pullRequests.copyFailed") : undefined,
        },
        hide: { label: t("chat.pullRequests.hide"), disabled: props().dismissDisabled ?? false },
      };
    }),
    copy: () => void clipboard.copy(),
    hide() {
      const pullRequest = untracked(shown);
      const { dismissDisabled, onDismiss } = untracked(props);
      if (pullRequest && !dismissDisabled) {
        onDismiss(pullRequest);
      }
    },
  };
}
