import type { AgentsListResult, GatewayAgentRow } from "@ui/api/types.ts";
import type { AgentSelectionCapability } from "@ui/app/agent-selection.ts";
import type { AgentSelectOption } from "@ui/components/agent-select-types.ts";
import { registerSettingsSidebarEnglish } from "@ui/i18n/locales/en-settings-sidebar.ts";
import {
  countAgentLabels,
  listSelectableAgents,
  normalizeAgentLabel,
} from "@ui/lib/agents/display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createSharedOwnerProjection } from "@ui/lib/reactive/shared-owner-projection.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";

registerEnglishCatalog(registerSettingsSidebarEnglish);

/** An agent of `agents.list`, which also says which agent created it. */
export type AgentRosterRow = AgentsListResult["agents"][number];

/**
 * The choices for the agents of the gateway as a tree: an agent that another agent created comes
 * after its creator and says so. Two agents of the same name also show their ids. The system
 * agent is left out. Call it in a computed.
 */
export function agentTreeOptions(roster: readonly AgentRosterRow[]): AgentSelectOption[] {
  const agents = listSelectableAgents(roster).map((agent) => ({
    ...agent,
    id: normalizeAgentId(agent.id),
    creatorAgentId: agent.creatorAgentId && normalizeAgentId(agent.creatorAgentId),
  }));
  const ids = new Set(agents.map(({ id }) => id));
  const labels = countAgentLabels(agents);
  const isCreated = ({ id, creatorAgentId }: AgentRosterRow) =>
    Boolean(creatorAgentId) && creatorAgentId !== id && ids.has(creatorAgentId ?? "");
  const created = Map.groupBy(agents.filter(isCreated), (agent) => agent.creatorAgentId);

  const options = new Map<string, AgentSelectOption>();
  const append = (agent: GatewayAgentRow, creator?: string) => {
    const { id } = agent;
    if (options.has(id)) {
      return;
    }
    const label = normalizeAgentLabel(agent);
    const isAmbiguous = label !== id && (labels.get(label) ?? 0) > 1;
    const details = [isAmbiguous && id, creator && t("agents.createdBy", { id: creator })];
    options.set(id, {
      value: id,
      label,
      agent,
      description: details.filter(Boolean).join(" · ") || undefined,
    });
    for (const child of created.get(id) ?? []) {
      append(child, isAmbiguous ? `${label} (${id})` : label);
    }
  };
  agents.filter((agent) => !isCreated(agent)).forEach((agent) => append(agent));
  // Agents that created each other have no beginning.
  agents.forEach((agent) => append(agent));
  return [...options.values()];
}

export type AgentScopeParams = {
  readonly agents: readonly GatewayAgentRow[];
  /** Agents that are gone but still have something on the page. */
  readonly additionalAgentIds?: readonly string[];
  readonly selection: AgentSelectionCapability;
  /** False leaves out "All agents" and chooses one agent. */
  readonly allowAll?: boolean;
  /** Replaces the scope of `selection`. */
  readonly selectedId?: string | null;
};

export type AgentScopeChoice = {
  readonly options: readonly AgentSelectOption[];
  /** `""` stands for all agents. */
  readonly selected: string;
  readonly allowAll: boolean;
};

const selectionState = createSharedOwnerProjection(
  (selection: AgentSelectionCapability) => selection.state,
);

/** The choices for a page about one or all agents, or null with a single agent. Call it in a computed. */
export function agentScopeChoice(params: AgentScopeParams): AgentScopeChoice | null {
  const { agents: roster, additionalAgentIds = [], selection, allowAll = true } = params;
  const selectable = listSelectableAgents(roster);
  if (selectable.length <= 1) {
    return null;
  }
  const requested = params.selectedId ?? selectionState(selection).read().scopeId ?? "";
  const selectedId = requested ? normalizeAgentId(requested) : "";
  const systemIds = new Set(
    roster.filter(({ kind }) => kind === "system").map(({ id }) => normalizeAgentId(id)),
  );
  const byId = new Map<string, GatewayAgentRow>();
  for (const agent of selectable) {
    const id = normalizeAgentId(agent.id);
    byId.set(id, id === agent.id ? agent : { ...agent, id });
  }
  for (const value of [...additionalAgentIds, selectedId]) {
    const id = value.trim() && normalizeAgentId(value);
    if (id && !systemIds.has(id) && !byId.has(id)) {
      byId.set(id, { id });
    }
  }
  const agents = [...byId.values()].toSorted((left, right) =>
    normalizeAgentLabel(left).localeCompare(normalizeAgentLabel(right)),
  );
  const selected = !systemIds.has(selectedId) ? selectedId : allowAll ? "" : (agents[0]?.id ?? "");
  const options: AgentSelectOption[] = agents.map((agent) => ({
    value: agent.id,
    label: normalizeAgentLabel(agent),
    agent,
  }));
  return {
    options: allowAll
      ? [{ value: "", label: t("agentScope.allAgents"), icon: "users" }, ...options]
      : options,
    selected,
    allowAll,
  };
}

export function selectAgentScope(
  { selection }: Pick<AgentScopeParams, "selection">,
  allowAll: boolean,
  value: string,
): void {
  if (allowAll) {
    selection.setScope(value || null);
  } else {
    selection.set(value || null);
  }
}
