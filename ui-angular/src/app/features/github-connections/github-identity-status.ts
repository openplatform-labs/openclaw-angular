import { computed, type Signal } from "@angular/core";
import { registerGitHubConnectionsEnglish } from "@ui/i18n/locales/en-github-connections.ts";
import { formatUiError, formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatDateTimeMs } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { GitHubIdentityView } from "../../pages/agents/state/github-identity-view";
import { createSettledRead } from "../../pages/agents/state/settled-read";

registerEnglishCatalog(registerGitHubConnectionsEnglish);

export type GitHubIdentityState = ReturnType<GitHubIdentityView["read"]>;
export type GitHubIdentityFacts = NonNullable<GitHubIdentityState["status"]>["effective"];

export type GitHubStatus = {
  kind: "ok" | "warn" | "danger" | "muted" | "accent";
  label: string;
};
export type GitHubProperty = { label: string; value: string };

const CREDENTIAL_STATUS = {
  available: { kind: "ok", label: "agentTools.githubStateVerified" },
  unverified: { kind: "warn", label: "agentTools.githubStateUnverified" },
  rate_limited: { kind: "warn", label: "agentTools.githubStateRateLimited" },
  unavailable: { kind: "danger", label: "agentTools.githubStateUnavailable" },
  configured_unavailable: { kind: "danger", label: "agentTools.githubStateConfiguredUnavailable" },
} as const;
const CREDENTIAL_KIND = {
  native: "agentTools.githubKindNative",
  "managed-pat": "agentTools.githubKindPat",
  "managed-oauth": "agentTools.githubKindOAuth",
  "app-installation": "agentTools.githubKindAppInstallation",
} as const;
const REFRESH_STATE = {
  available: "agentTools.githubRefreshAvailable",
  expired: "agentTools.githubRefreshExpired",
  unavailable: "agentTools.githubRefreshUnavailable",
  refreshing: "agentTools.githubRefreshRefreshing",
  failed: "agentTools.githubRefreshFailed",
  not_applicable: "common.na",
} as const;

export const gitHubCredentialKind = (identity: GitHubIdentityFacts) =>
  t(CREDENTIAL_KIND[identity.credentialKind]);

/** The health of a known identity, or how the read of an unknown one stands. */
export function createGitHubHealth(
  identity: () => GitHubIdentityFacts | null | undefined,
  request: () => Pick<GitHubIdentityState, "statusCompletion">,
): Signal<GitHubStatus> {
  const read = createSettledRead(() => request().statusCompletion);
  return computed(() => {
    const facts = identity();
    if (facts) {
      const { kind, label } = CREDENTIAL_STATUS[facts.credentialState];
      return { kind, label: t(label) };
    }
    const { pending, error } = read();
    return pending
      ? { kind: "muted", label: t("githubConnections.checking") }
      : error === undefined
        ? { kind: "muted", label: t("githubConnections.notLoaded") }
        : { kind: "warn", label: t("githubConnections.statusUnavailable") };
  });
}

/** The message of a refused action, otherwise of the newest failed read or change. */
export function createGitHubError(
  request: () => Pick<GitHubIdentityState, "error" | "completion">,
): Signal<string | null> {
  const completed = createSettledRead(() => request().completion);
  return computed(() => {
    const { error } = request();
    if (error) {
      return formatUiExternalText(error);
    }
    const failure = completed().error;
    return failure === undefined ? null : formatUiExternalText(formatUiError(failure));
  });
}

export function gitHubDetails(identity: GitHubIdentityFacts | null): GitHubProperty[] {
  if (!identity) {
    return [];
  }
  const { gitAuthor, accessExpiresAtMs } = identity;
  const rows = [
    {
      label: t("agentTools.githubEffectiveAuthor"),
      value:
        [gitAuthor.name, gitAuthor.email].filter(Boolean).join(" · ") ||
        t("agentTools.githubAuthorUnset"),
    },
    { label: t("agentTools.githubEffectiveCredential"), value: gitHubCredentialKind(identity) },
  ];
  if (identity.credentialKind === "managed-oauth") {
    rows.push(
      {
        label: t("agentTools.githubEffectiveAccessExpiry"),
        value: accessExpiresAtMs ? formatDateTimeMs(accessExpiresAtMs) : t("common.na"),
      },
      {
        label: t("agentTools.githubEffectiveRefresh"),
        value: t(REFRESH_STATE[identity.refreshState]),
      },
      {
        label: t("agentTools.githubEffectiveScopes"),
        value: identity.oauthScopes.join(", ") || t("common.none"),
      },
    );
  }
  return rows;
}
