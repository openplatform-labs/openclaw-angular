import { computed, untracked, type Signal } from "@angular/core";
import type {
  ControlUiSessionBranch,
  ControlUiSessionPullRequests,
} from "@openclaw-src/gateway/control-ui-contract.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { resolveGitDiff, type GitDiffView } from "../pull-requests/pull-request-presentation";

export interface PublicationReviewProps {
  readonly publication: GitHubPublicationView;
  readonly presented: boolean;
  readonly branch?: ControlUiSessionBranch | null;
  readonly repository?: ControlUiSessionPullRequests["repository"];
  readonly onDismissBranch?: (branch: ControlUiSessionBranch) => void;
}

export interface PublicationReviewView {
  readonly title: string;
  /** What will be, or was, published. Undefined when it is not known. */
  readonly context:
    | {
        readonly repository: string;
        readonly branch: string | undefined;
        readonly baseBranch: string | undefined;
        readonly diff: GitDiffView | undefined;
      }
    | undefined;
  /** An alert in place of the actions. */
  readonly unavailable: { readonly title: string; readonly error: string | undefined } | undefined;
  readonly hide:
    { readonly text: string; readonly label: string; readonly disabled: boolean } | undefined;
}

export interface PublicationReview {
  readonly view: Signal<PublicationReviewView>;
  hideBranch(): void;
}

function reviewContext(props: PublicationReviewProps): PublicationReviewView["context"] {
  const { result, confirmation, locked } = props.publication;
  if (result?.status === "published") {
    return {
      repository: result.repository,
      branch: result.branch,
      baseBranch: undefined,
      diff: undefined,
    };
  }
  if (confirmation) {
    const { repository, branch, baseBranch } = confirmation;
    return { repository, branch, baseBranch, diff: undefined };
  }
  if (locked || result) {
    return undefined;
  }
  const { branch } = props;
  const repository = branch ?? props.repository;
  return repository
    ? {
        repository: `${repository.owner}/${repository.repo}`,
        branch: branch?.branch,
        baseBranch: undefined,
        diff: branch ? resolveGitDiff(branch) : undefined,
      }
    : undefined;
}

/**
 * The page of a phone on which the user reviews a publication before it is sent. Use it with
 * `createPublicationControls({mobile: true})`. Port of
 * ui/src/pages/chat/components/chat-github-publication-mobile.tsx.
 */
export function createPublicationReview(props: Signal<PublicationReviewProps>): PublicationReview {
  const hideable = computed(() => {
    const { branch, onDismissBranch, publication } = props();
    return branch && onDismissBranch && !publication.locked && !publication.result
      ? { branch, disabled: publication.activity !== null, run: onDismissBranch }
      : undefined;
  });
  return {
    view: computed(() => {
      const { publication } = props();
      const hide = hideable();
      return {
        title: t("githubPublication.title"),
        context: reviewContext(props()),
        unavailable: publication.optionsUnavailable
          ? {
              title: t("githubPublication.statusUnavailable"),
              error: publication.error ?? undefined,
            }
          : undefined,
        hide: hide && {
          text: t("chat.pullRequests.hide"),
          label: t("chat.pullRequests.dismissBranch", { branch: hide.branch.branch }),
          disabled: hide.disabled,
        },
      };
    }),
    hideBranch() {
      const hide = untracked(hideable);
      if (hide && !hide.disabled && untracked(props).presented) {
        hide.run(hide.branch);
      }
    },
  };
}
