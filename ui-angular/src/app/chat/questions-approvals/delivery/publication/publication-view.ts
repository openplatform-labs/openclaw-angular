import { registerGitHubEnglish } from "@ui/i18n/locales/en-github.ts";
import { resolveAvatarInitials } from "@ui/lib/identity-avatar.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  personalGitHubPublicationSelection,
  selectedGitHubPublisher,
  type GitHubPublicationView,
} from "@ui/lib/sessions/github-publication-owner.ts";

registerEnglishCatalog(registerGitHubEnglish);

export type PublicationSource = "shared" | "personal";
export type PublicationActionKind = "publish" | "confirm" | "refresh" | "new";

export interface PublicationIdentity {
  readonly login: string;
  /** "@login" */
  readonly name: string;
  /** From the gateway. Show the initials when it cannot be loaded. */
  readonly avatarUrl: string | undefined;
  readonly initials: string;
}

export interface PublicationAccountRow extends PublicationIdentity {
  readonly source: PublicationSource;
  /** Whose account it is. */
  readonly label: string;
  /** For the accessible name. */
  readonly text: string;
  readonly checked: boolean;
}

export interface PublicationAccounts {
  readonly label: string;
  /** The trigger names the chosen account on a phone. */
  readonly triggerLabel: string;
  readonly rows: readonly PublicationAccountRow[];
  /** Both accounts have the same name, so each row needs its label. */
  readonly duplicateLogin: boolean;
  readonly disabled: boolean;
}

/** What stands beside the pull request. Null: there is nothing to do. */
export type PublicationAction =
  | {
      readonly kind: "published";
      readonly href: string;
      readonly label: string;
      readonly dismiss: { readonly label: string; readonly disabled: boolean } | undefined;
    }
  | {
      /** The accounts could not be read. */
      readonly kind: "unavailable";
      readonly label: string;
      readonly tooltip: string;
      readonly disabled: boolean;
    }
  | {
      readonly kind: "button";
      readonly action: PublicationActionKind;
      readonly label: string;
      readonly busy: boolean;
      readonly disabled: boolean;
    };

export interface PublicationDetails {
  readonly state: NonNullable<GitHubPublicationView["result"]>["status"] | "selection";
  /** The summary of the disclosure around `more`. An inline view shows only `more`. */
  readonly headline: { readonly text: string; readonly alert: boolean } | undefined;
  readonly more: readonly string[];
  readonly account: { readonly text: string; readonly source: string } | undefined;
  /** Not on a phone, which has this button in the heading. */
  readonly refresh: { readonly label: string } | undefined;
  readonly notes: readonly string[];
  /** What the user confirms: the accepted snapshot, not the branch of today. */
  readonly confirmation:
    | {
        readonly target: string;
        readonly push: string;
        readonly snapshotLabel: string;
        readonly commits: readonly { readonly label: string; readonly hash: string }[];
      }
    | undefined;
}

function sourceLabel(source: string): string {
  return t(
    source === "personal"
      ? "githubPublication.personal"
      : source === "agent-override"
        ? "githubPublication.agent"
        : "githubPublication.system",
  );
}

/** A personal account needs no choice when it is the only one. */
const offeredSelection = (publication: GitHubPublicationView) =>
  publication.selection ??
  (publication.options?.shared ? null : personalGitHubPublicationSelection(publication.options));

const identity = (login: string, avatarUrl: string | undefined): PublicationIdentity => ({
  login,
  name: `@${login}`,
  avatarUrl,
  initials: resolveAvatarInitials({ username: login }).initials,
});

function avatarUrl(
  options: GitHubPublicationView["options"],
  publisher: { source: string; accountId: number },
): string | undefined {
  const source = publisher.source === "personal" ? "personal" : "shared";
  const offered = source === "personal" ? options?.personal?.account : options?.shared;
  return offered?.accountId === publisher.accountId ? options?.avatarUrls?.[source] : undefined;
}

/** The accounts to choose from. Null when there is only one, or the choice was made. */
export function resolvePublicationAccounts(
  publication: GitHubPublicationView,
  mobile = false,
): PublicationAccounts | null {
  const { options, selection } = publication;
  const personal = personalGitHubPublicationSelection(options);
  const shared = options?.shared;
  if (
    publication.result ||
    publication.locked ||
    publication.optionsUnavailable ||
    !publication.onSelect ||
    !shared ||
    !personal
  ) {
    return null;
  }
  const duplicateLogin = shared.login === personal.account.login;
  const row = (source: PublicationSource, login: string, label: string): PublicationAccountRow => ({
    ...identity(login, options?.avatarUrls?.[source]),
    source,
    label,
    text: `@${login}${mobile || duplicateLogin ? ` · ${label}` : ""}`,
    checked: selection?.source === source,
  });
  const rows = [
    row("shared", shared.login, sourceLabel(shared.source)),
    row("personal", personal.account.login, sourceLabel("personal")),
  ];
  const chosen = mobile ? rows.find((candidate) => candidate.checked) : undefined;
  const label = t("githubPublication.account");
  return {
    label,
    triggerLabel: chosen ? `${label}: ${chosen.label}, ${chosen.name}` : label,
    rows,
    duplicateLogin,
    disabled: publication.activity !== null,
  };
}

/** The account that publishes, or did. The row of the phone shows it. */
export function resolvePublicationAccount(
  publication: GitHubPublicationView,
): PublicationIdentity | undefined {
  const publisher = publication.result
    ? publication.result.publisher
    : selectedGitHubPublisher(offeredSelection(publication));
  return publisher && identity(publisher.login, avatarUrl(publication.options, publisher));
}

export function resolvePublicationAction(
  publication: GitHubPublicationView,
  state: { busy: boolean; publishLabel?: string; pendingLabel?: string },
): PublicationAction | null {
  const { result, activity } = publication;
  const busy = state.busy || activity !== null;
  if (result?.status === "published") {
    return {
      kind: "published",
      href: result.url,
      label: t("chat.pullRequests.openPublishedPr"),
      dismiss: publication.onNewAction && { label: t("common.dismiss"), disabled: busy },
    };
  }
  if (publication.optionsUnavailable) {
    return {
      kind: "unavailable",
      label: t("githubPublication.refresh"),
      tooltip: `${t("githubPublication.statusUnavailable")}: ${publication.error}`,
      disabled: busy,
    };
  }
  const pendingLabel =
    activity === "read"
      ? t("common.loading")
      : (state.pendingLabel ?? t("chat.pullRequests.publishing"));
  if (result?.status === "failed") {
    return publication.onNewAction
      ? {
          kind: "button",
          action: "new",
          label: t(
            publication.canPublishShared || publication.canPublishPersonal
              ? "githubPublication.newAction"
              : "common.dismiss",
          ),
          busy,
          disabled: busy,
        }
      : null;
  }
  if (result?.status === "needs_confirmation") {
    return publication.onConfirm
      ? {
          kind: "button",
          action: "confirm",
          label:
            result.publisher?.source === "personal"
              ? t("githubPublication.publishAs", { account: result.publisher.login })
              : t("githubPublication.confirm"),
          busy,
          disabled: busy || !publication.personalReady,
        }
      : null;
  }
  if (result) {
    return {
      kind: "button",
      action: "refresh",
      label: busy ? pendingLabel : t("githubPublication.check"),
      busy,
      disabled: busy,
    };
  }
  const selection = offeredSelection(publication);
  return publication.onPublish
    ? {
        kind: "button",
        action: "publish",
        label: busy
          ? pendingLabel
          : publication.locked
            ? t("chat.pullRequests.retryPublication")
            : !publication.selection && selection?.source === "personal"
              ? t("githubPublication.publishAs", { account: selection.account.login })
              : (state.publishLabel ?? t("chat.pullRequests.publishPr")),
        busy,
        disabled:
          busy || !selection || (selection.source === "personal" && !publication.personalReady),
      }
    : null;
}

export function githubPublicationState(publication: GitHubPublicationView) {
  if (publication.error) {
    return "unavailable";
  }
  return (
    publication.result?.status ??
    (publication.locked ? (publication.activity !== null ? "active" : "unknown") : undefined)
  );
}

function headline(publication: GitHubPublicationView): PublicationDetails["headline"] {
  switch (githubPublicationState(publication)) {
    case "unavailable":
      return { text: t("githubPublication.statusUnavailable"), alert: true };
    case "failed":
      return { text: t("githubPublication.statusFailed"), alert: true };
    case "needs_confirmation":
      return { text: t("githubPublication.statusConfirm"), alert: false };
    case "active":
    case "publishing":
      return { text: t("githubPublication.statusPublishing"), alert: false };
    case "requested":
      return { text: t("githubPublication.statusRequested"), alert: false };
    case "unknown":
      return { text: t("githubPublication.statusUnknown"), alert: true };
    default:
      return undefined;
  }
}

function hasNoAccount(publication: GitHubPublicationView): boolean {
  const { options, result, locked } = publication;
  return Boolean(
    options &&
    !options.shared &&
    !offeredSelection(publication) &&
    !result &&
    !locked &&
    publication.activity === null &&
    (publication.canPublishShared || publication.canPublishPersonal),
  );
}

/** Reading again can help: an error, no account, a failure, or a review that cannot go on. */
const canRefresh = (publication: GitHubPublicationView): boolean =>
  publication.activity === null &&
  Boolean(
    publication.error ||
    hasNoAccount(publication) ||
    publication.result?.status === "failed" ||
    (publication.result?.status === "needs_confirmation" && !publication.onConfirm),
  );

/** The button in the heading of the phone view. */
export const showsMobileRefresh = (publication: GitHubPublicationView): boolean =>
  (publication.activity === null && publication.optionsUnavailable) || canRefresh(publication);

/** The outcome and what is in the way. Null when there is nothing to tell. */
export function resolvePublicationDetails(
  publication: GitHubPublicationView,
  mobile = false,
): PublicationDetails | null {
  const { result, confirmation, error, locked, options } = publication;
  const personalUnavailable =
    offeredSelection(publication)?.source === "personal" && !publication.personalReady;
  const noAccount = hasNoAccount(publication);
  if (
    (result?.status === "published" && !error) ||
    publication.optionsUnavailable ||
    !(result || confirmation || error || locked || personalUnavailable || noAccount)
  ) {
    return null;
  }
  const message =
    result?.status === "failed"
      ? result.nextAction
      : result && result.status !== "published"
        ? result.message
        : undefined;
  const publisher = result ? result.publisher : selectedGitHubPublisher(publication.selection);
  const reported = Boolean(result || locked || error);
  return {
    state: result?.status ?? "selection",
    headline: headline(publication),
    more: reported
      ? [
          message,
          error,
          locked && !result && publication.activity === null
            ? t("githubPublication.unknown")
            : undefined,
        ].filter((text): text is string => Boolean(text))
      : [],
    account:
      reported && publisher
        ? {
            text: t("githubPublication.publishAs", { account: publisher.login }),
            source: sourceLabel(publisher.source),
          }
        : undefined,
    refresh:
      !mobile && canRefresh(publication) ? { label: t("githubPublication.refresh") } : undefined,
    notes: [
      ...(noAccount
        ? [
            t(
              `githubPublication.sharedUnavailable.${options?.sharedUnavailableReason ?? "unknown"}`,
            ),
            ...(options?.personal === null ? [t("githubPublication.unidentified")] : []),
          ]
        : []),
      ...(personalUnavailable ? [t("githubPublication.personalWorkspace")] : []),
    ],
    confirmation: confirmation
      ? {
          target: t("githubPublication.target", {
            repository: confirmation.repository,
            base: confirmation.baseBranch,
          }),
          push: t("githubPublication.pushTarget", {
            repository: confirmation.pushRepository,
            branch: confirmation.branch,
          }),
          snapshotLabel: t("githubPublication.snapshot"),
          commits: [
            { label: t("githubPublication.head"), hash: confirmation.sourceHeadCommit },
            { label: t("githubPublication.workspace"), hash: confirmation.workspaceTree },
          ],
        }
      : undefined,
  };
}
