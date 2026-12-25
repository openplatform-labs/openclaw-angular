import { computed } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { GitHubIdentityView } from "../../pages/agents/state/github-identity-view";
import { createGitHubError, createGitHubHealth, gitHubDetails } from "./github-identity-status";

/** The account that one agent uses, for the agent's own page. Changes happen on the profile. */
export function createGitHubIdentitySection(identity: GitHubIdentityView) {
  const facts = computed(() => identity.read().status?.effective ?? null);
  const health = createGitHubHealth(facts, identity.read);
  return {
    /** Null without the access to read the status. */
    verify: computed(() => {
      const view = identity.read();
      return view.statusReadable
        ? {
            disabled: view.loading || view.busy || view.authorizationActive,
            run: () => void identity.verify(),
          }
        : null;
    }),
    /** The account name. Null while it is unknown: then `health` stands in its place. */
    account: computed(() => {
      const current = facts();
      return (
        current && (current.account ? `@${current.account.login}` : t("agentTools.githubNoAccount"))
      );
    }),
    use: computed(() => {
      const current = facts();
      return (
        current &&
        t(
          current.source === "agent-override"
            ? "githubConnections.ownAccount"
            : "githubConnections.usesShared",
        )
      );
    }),
    health,
    details: computed(() => gitHubDetails(facts())),
    error: createGitHubError(identity.read),
  };
}
