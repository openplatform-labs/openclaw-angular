import { computed, effect, signal, untracked } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { agentRosterOptions } from "../../pages/config/shell/agent-roster-options";

/**
 * The agent whose settings are shown, and the agents to choose from. Loads the names and pictures
 * of the agents on screen. Needs an injection context.
 */
export function createSettingsAgentChoice(
  context: Pick<ApplicationContext, "agents" | "agentIdentity" | "settingsAgentSelection">,
) {
  const { agentIdentity, settingsAgentSelection } = context;
  const roster = projectOwner(context.agents, (owner) => owner.state);
  const identities = projectOwner(agentIdentity, (owner) => owner.entries());
  const selection = projectOwner(settingsAgentSelection, (owner) => owner.state.selectedId);
  const agents = computed(() => roster.read().agentsList?.agents);
  const shown = signal<readonly string[]>([]);

  const selected = computed(() => selection.read());
  const targets = computed(() => [...new Set([selected(), ...shown()])], {
    equal: (left, right) => left.length === right.length && left.every((id, i) => id === right[i]),
  });
  effect(() => {
    // Again after each change: an identity can be dropped when the agent changes.
    identities.read();
    const ids = targets();
    untracked(() => void agentIdentity.ensure(ids));
  });

  return {
    options: computed(() => agentRosterOptions(agents() ?? [])),
    selected: computed(() => selected() ?? ""),
    identities: computed(() =>
      Object.fromEntries(identities.read().map((identity) => [identity.agentId, identity])),
    ),
    loading: computed(() => !agents() && roster.read().agentsLoading),
    show: (agentIds: readonly string[]) => shown.set(agentIds),
    choose: (agentId: string) => settingsAgentSelection.set(agentId),
  };
}

export type SettingsAgentChoice = ReturnType<typeof createSettingsAgentChoice>;
