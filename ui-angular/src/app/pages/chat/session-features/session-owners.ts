import { DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { userProfileDisplayName } from "@openclaw-src/shared/user-profile-display-name.js";
import type { ApplicationContext } from "@ui/app/context.ts";
import { normalizeAgentTargetLabel } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { profileAvatarUrl, profileDirectory } from "@ui/lib/profile-directory.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { sessionSelfOwner, type SessionOwnerOption } from "@ui/lib/session-owner.ts";

export type SessionOwnerChoices = {
  /** The user first, then agents, then people. */
  readonly owners: readonly SessionOwnerOption[];
  readonly self: SessionOwnerOption | null;
  readonly loading: boolean;
  readonly error: string | null;
  /** Whether there is anyone else to give the session to, or a list to load again. */
  readonly showAssignment: boolean;
};

export interface SessionOwners {
  /** Undefined until the menu was opened. */
  readonly choices: Signal<SessionOwnerChoices | undefined>;
  /** Loads the people of the gateway. Call it when the menu opens and to try again. */
  load(): void;
}

/** Who can own a session: the people and the agents of the gateway. */
export function createSessionOwners(context: ApplicationContext): SessionOwners {
  const { agentIdentity, agents, gateway } = context;
  const directory = profileDirectory(gateway);
  const choices = signal<SessionOwnerChoices | undefined>(undefined);
  let showAssignment = false;
  let stops: (() => void)[] | undefined;

  const read = (): SessionOwnerChoices => {
    const self = sessionSelfOwner(gateway.snapshot.selfUser);
    const owners: SessionOwnerOption[] = (directory.result?.profiles ?? [])
      .filter((profile) => !profile.mergedInto && profile.id !== self?.id)
      .map((profile) => ({
        type: "human",
        id: profile.id,
        identity: { type: "profile", id: profile.id },
        label:
          userProfileDisplayName(profile.id, profile.displayName, profile.githubIdentity?.login) ||
          profile.id,
        avatarUrl: profileAvatarUrl(profile),
      }));
    for (const agent of agents.state.agentsList?.agents ?? []) {
      const identity = agentIdentity.get(agent.id);
      owners.push({
        type: "agent",
        id: agent.id,
        identity: { type: "agent", id: agent.id },
        label: normalizeAgentTargetLabel(agent, identity),
        avatarUrl: resolveAgentAvatarUrl(agent, identity) ?? undefined,
      });
    }
    owners.sort(
      (left, right) =>
        left.type.localeCompare(right.type) ||
        (left.label ?? left.id).localeCompare(right.label ?? right.id) ||
        left.id.localeCompare(right.id),
    );
    if (self) {
      owners.unshift(self);
    }
    return {
      self,
      owners: [...new Map(owners.map((owner) => [`${owner.type}:${owner.id}`, owner])).values()],
      loading: directory.loading,
      error: directory.error ? formatUiError(directory.error, t("common.failed")) : null,
      showAssignment,
    };
  };
  const publish = () => choices.set(untracked(read));

  inject(DestroyRef).onDestroy(() => stops?.forEach((stop) => stop()));
  return {
    choices: choices.asReadonly(),
    load: () => {
      const retry = Boolean(directory.error);
      // Subscribing already loads the directory, so nobody pays for a menu that stays closed.
      stops ??= [directory, agents, agentIdentity, gateway].map((source) =>
        source.subscribe(publish),
      );
      void directory.load(true);
      showAssignment =
        read().owners.length > 1 || retry || (directory.loading && !directory.result);
      publish();
    },
  };
}
