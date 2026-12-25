import { computed } from "@angular/core";
import type { GitHubAuthorizationState } from "@ui/features/github-connections/github-identity-shared.ts";
import { formatUiErrorDetails, formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatDateTimeMs } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { GitHubIdentityView } from "../../pages/agents/state/github-identity-view";
import type { GitHubStatus } from "./github-identity-status";

type AuthorizationCode = Extract<GitHubAuthorizationState, { userCode: string }>;
type Action = { label: string; run: () => void };

export type GitHubAuthorizationStep =
  /** Not connected, or without the access that this account needs. */
  | { kind: "unavailable"; title: string | null; status: GitHubStatus; description: string | null }
  | { kind: "starting"; title: string; status: GitHubStatus; cancel: Action | null }
  | {
      kind: "code";
      title: string;
      description: string;
      /** Raw text of a failed cancellation, for the closed details below the description. */
      detail: string | null;
      status: GitHubStatus;
      open: { label: string; href: string };
      /** Recreate the copy control when `value` changes, so that an old result cannot show. */
      code: { title: string; description: string; value: string; copyLabel: string };
      expires: { label: string; value: string };
      cancel: Action | null;
    }
  | {
      kind: "connect";
      title: string;
      /** Set after a sign-in that ended without an account. It takes the place of `title`. */
      failure: { status: GitHubStatus; description: string | null; detail: string | null } | null;
      hint: string;
      start: Action;
      /** Beside `start` after a failure, otherwise in a row of its own. */
      token: (Action & { title: string; hint: string }) | null;
    };

export type GitHubTokenForm = {
  token: string;
  tokenVisible: boolean;
  name: string;
  email: string;
  /** For all fields and Save. */
  disabled: boolean;
  saving: boolean;
  saveLabel: string;
};

const CODE_STATUS = {
  code: "agentTools.githubCodeReady",
  pending: "agentTools.githubWaiting",
  cancelling: "agentTools.githubCancelling",
  finishing: "agentTools.githubFinishing",
  cancel_error: "agentTools.githubCancelFailed",
  network_error: "agentTools.githubNetworkRetry",
} as const;
const FAILURE = {
  expired: "agentTools.githubExpired",
  access_denied: "agentTools.githubDenied",
  incorrect_device_code: "agentTools.githubIncorrectCode",
  failed: null,
} as const;
const hasFailed = (phase: GitHubAuthorizationState["phase"]): phase is keyof typeof FAILURE =>
  phase in FAILURE;

/** Sign-in and token form of one connection. The identity keeps the drafts and the secret. */
export function createGitHubConnectionSetup(
  identity: GitHubIdentityView,
  saveLabel?: () => string,
) {
  const cancel = () => void identity.cancelAuthorization();

  function codeStep(state: AuthorizationCode): GitHubAuthorizationStep {
    const { phase } = state;
    const uncertain = phase === "cancel_error";
    return {
      kind: "code",
      title: t("agentTools.githubAuthorization"),
      description: t(
        uncertain ? "agentTools.githubCancelFailedHint" : "agentTools.githubAuthorizationHint",
      ),
      detail: uncertain && state.message ? formatUiErrorDetails(state.message) : null,
      status: {
        kind: uncertain || phase === "network_error" ? "warn" : "accent",
        label: t(
          phase === "pending" && state.slowedDown
            ? "agentTools.githubSlowDown"
            : CODE_STATUS[phase],
        ),
      },
      open: { label: t("agentTools.githubOpen"), href: state.verificationUri },
      code: {
        title: t("agentTools.githubDeviceCode"),
        description: t("agentTools.githubDeviceCodeHint"),
        value: state.userCode,
        copyLabel: t("agentTools.githubCopyCode"),
      },
      expires: {
        label: t("agentTools.githubExpires"),
        value: formatDateTimeMs(state.displayExpiresAtMs, {
          dateStyle: "medium",
          timeStyle: "short",
        }),
      },
      cancel:
        phase === "cancelling" || phase === "finishing"
          ? null
          : { label: t(uncertain ? "agentTools.githubRetryCancel" : "common.cancel"), run: cancel },
    };
  }

  /** Null while the token form takes its place. */
  const authorization = computed<GitHubAuthorizationStep | null>(() => {
    const view = identity.read();
    const personal = view.scope === "personal";
    const state = view.authorization;
    if (!view.connectionReady) {
      return {
        kind: "unavailable",
        title: t("agentTools.githubConnection"),
        status: { kind: "muted", label: t("agentTools.githubDisconnected") },
        description: null,
      };
    }
    if (!view.statusReadable || !view.authorizable) {
      return {
        kind: "unavailable",
        title: null,
        status: {
          kind: view.statusReadable ? "warn" : "danger",
          label: t("agentTools.githubAccessRequired"),
        },
        description: t(
          !personal
            ? "agentTools.githubAdminRequired"
            : view.statusReadable
              ? "agentTools.githubPersonalSignInRequired"
              : "agentTools.githubReadRequired",
        ),
      };
    }
    if ("userCode" in state) {
      return codeStep(state);
    }
    if (state.phase === "starting" || state.phase === "cancelling") {
      const starting = state.phase === "starting";
      return {
        kind: "starting",
        title: t("agentTools.githubAuthorization"),
        status: {
          kind: "accent",
          label: t(starting ? "agentTools.githubStarting" : "agentTools.githubCancelling"),
        },
        cancel: starting ? { label: t("common.cancel"), run: cancel } : null,
      };
    }
    if (view.patVisible) {
      return null;
    }
    const failure = hasFailed(state.phase) ? FAILURE[state.phase] : undefined;
    return {
      kind: "connect",
      title: t("agentTools.githubAuthorization"),
      failure:
        failure === undefined
          ? null
          : {
              status: { kind: "danger", label: t("agentTools.githubAuthorizationFailed") },
              description: failure && formatUiExternalText(t(failure)),
              detail:
                state.phase === "failed" && state.message
                  ? formatUiErrorDetails(state.message)
                  : null,
            },
      hint: t("agentTools.githubConnectHint"),
      start: {
        label: t("githubConnections.continue"),
        run: () => void identity.startAuthorization(),
      },
      token: personal
        ? null
        : {
            title: t("agentTools.githubPatFallback"),
            hint: t("agentTools.githubPatFallbackHint"),
            label: t("agentTools.githubUsePat"),
            run: () => identity.showPatFallback(),
          },
    };
  });

  const tokenForm = computed<GitHubTokenForm | null>(() => {
    const view = identity.read();
    if (!view.patVisible) {
      return null;
    }
    const saving = identity.saving();
    return {
      token: view.draft.token,
      tokenVisible: view.tokenRevealed,
      name: view.draft.name,
      email: view.draft.email,
      disabled: saving || !view.connectionReady || !view.configurable || view.authorizationActive,
      saving,
      saveLabel: saving ? t("common.saving") : (saveLabel?.() ?? t("agentTools.githubConfigure")),
    };
  });

  return {
    authorization,
    tokenForm,
    setDraft: identity.setDraft,
    toggleTokenVisibility: () => identity.toggleTokenVisibility(),
    /** Closes the token form. Disabled while `saving`. */
    cancelToken: () => identity.hidePatFallback(),
    save: () => void identity.configure(),
  };
}

export type GitHubConnectionSetup = ReturnType<typeof createGitHubConnectionSetup>;
