import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import type { NodeListNode } from "@openclaw-src/shared/node-list-types.ts";

export type NodeTarget = { id: string; label: string };

export type ConfigAgent = {
  id: string;
  name?: string;
  isDefault: boolean;
  record: Record<string, unknown>;
};

export function resolveConfigAgents(
  config: Readonly<Record<string, unknown>> | null,
): ConfigAgent[] {
  const agentsNode = isRecord(config?.agents) ? config.agents : null;
  const entries = isRecord(agentsNode?.entries) ? agentsNode.entries : {};
  const defaults = isRecord(agentsNode?.defaults) ? agentsNode.defaults : null;
  const systemAgent = isRecord(defaults?.systemAgent) ? defaults.systemAgent : null;
  const ids = Object.keys(entries);
  const defaultId =
    normalizeOptionalString(systemAgent?.agentId) ?? (ids.length === 1 ? ids[0] : undefined);
  return Object.entries(entries).flatMap(([id, record]) =>
    isRecord(record)
      ? [{ id, name: normalizeOptionalString(record.name), isDefault: id === defaultId, record }]
      : [],
  );
}

/** Nodes that advertise every command, by label. */
export function resolveNodeTargets(
  nodes: readonly NodeListNode[],
  requiredCommands: readonly string[],
): NodeTarget[] {
  return nodes
    .flatMap((node) => {
      const id = normalizeOptionalString(node.nodeId);
      const advertised = new Set(node.commands ?? []);
      if (!id || !requiredCommands.every((command) => advertised.has(command))) {
        return [];
      }
      const name = normalizeOptionalString(node.displayName) ?? id;
      return [{ id, label: name === id ? id : `${name} · ${id}` }];
    })
    .toSorted((left, right) => left.label.localeCompare(right.label));
}

export function agentDisplayName(agent: { id: string; name?: string }): string {
  const name = agent.name?.trim();
  if (!name) {
    return agent.id;
  }
  return name.toLowerCase() === agent.id.toLowerCase() ? name : `${name} (${agent.id})`;
}
