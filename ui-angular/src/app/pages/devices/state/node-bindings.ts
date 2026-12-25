import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { normalizeNullableString } from "@openclaw/normalization-core/string-coerce";
import type { NodeListNode } from "@openclaw-src/shared/node-list-types.ts";
import { resolveNodeIdFromCandidates } from "@openclaw-src/shared/node-match.ts";
import { sshNodeId } from "@openclaw-src/shared/ssh-nodes.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  agentDisplayName,
  resolveConfigAgents,
  resolveNodeTargets,
  type ConfigAgent,
} from "./config-targets";

registerEnglishCatalog(registerDevicesEnglish);

const RUN_COMMANDS = ["system.run"];

export type BindingOption = {
  /** Null keeps the default: any node, or the default binding for an agent. */
  nodeId: string | null;
  label: string;
  disabled: boolean;
};

export type BindingRow = {
  /** Null for the default binding. */
  agentId: string | null;
  title: string;
  description: string | null;
  selected: string | null;
  options: readonly BindingOption[];
  /** False when there is nothing to choose. */
  selectable: boolean;
};

export type NodeBindings = {
  /** A node can run commands. */
  supported: boolean;
  /** A binding exists, possibly to a node that is gone. */
  bound: boolean;
  rows: readonly BindingRow[];
};

type AgentBinding = {
  id: string;
  name?: string;
  isDefault: boolean;
  binding: string | null;
  allowedSsh?: ReadonlySet<string>;
};

export function resolveNodeBindings(
  config: Readonly<Record<string, unknown>> | null,
  nodes: readonly NodeListNode[],
): NodeBindings {
  const tools = isRecord(config?.tools) ? config.tools : {};
  const exec = isRecord(tools.exec) ? tools.exec : {};
  const defaultBinding = normalizeNullableString(exec.node);
  const configured = resolveConfigAgents(config).map(agentBinding);
  const agents: AgentBinding[] = configured.length
    ? configured
    : [{ id: "main", isDefault: true, binding: null }];
  const supported = resolveNodeTargets(nodes, RUN_COMMANDS).length > 0;
  return {
    supported,
    bound: defaultBinding !== null || agents.some((agent) => agent.binding !== null),
    rows: [
      {
        agentId: null,
        title: t("devices.binding.defaultBinding"),
        description: t("devices.binding.defaultBindingHint"),
        ...bindingChoices(nodes, defaultBinding, () => t("devices.binding.anyNode")),
      },
      ...agents.map((agent) => ({
        agentId: agent.id,
        title: agentDisplayName(agent),
        description: agent.isDefault ? t("devices.binding.defaultAgent") : null,
        ...bindingChoices(allowedNodes(nodes, agent.allowedSsh), agent.binding, (targetIds) =>
          t("devices.binding.useDefaultValue", {
            node:
              defaultBinding?.startsWith("ssh:") && !targetIds.has(defaultBinding)
                ? t("devices.binding.unavailable")
                : (defaultBinding ?? t("devices.binding.anyNode")),
          }),
        ),
      })),
    ],
  };
}

function agentBinding({ id, name, isDefault, record }: ConfigAgent): AgentBinding {
  const tools = isRecord(record.tools) ? record.tools : {};
  const exec = isRecord(tools.exec) ? tools.exec : {};
  const machines: unknown = exec.allowMachines;
  return {
    id,
    name,
    isDefault,
    binding: normalizeNullableString(exec.node),
    allowedSsh: Array.isArray(machines)
      ? new Set(machines.flatMap((entry) => (typeof entry === "string" ? [sshNodeId(entry)] : [])))
      : undefined,
  };
}

/** An agent limited to some SSH machines cannot be bound to the others. */
function allowedNodes(nodes: readonly NodeListNode[], allowedSsh?: ReadonlySet<string>) {
  return allowedSsh
    ? nodes.filter((node) => !node.nodeId.startsWith("ssh:") || allowedSsh.has(node.nodeId))
    : nodes;
}

function bindingChoices(
  nodes: readonly NodeListNode[],
  selected: string | null,
  defaultLabel: (targetIds: ReadonlySet<string>) => string,
) {
  const targets = resolveNodeTargets(nodes, RUN_COMMANDS);
  const resolved = selected === null ? undefined : findNodeId(nodes, selected);
  // Config may name a node by its display name. That spelling stays the selected value.
  const options: BindingOption[] = targets.map(({ id, label }) => ({
    nodeId: id === resolved ? selected : id,
    label,
    disabled: false,
  }));
  if (selected !== null && !options.some((option) => option.nodeId === selected)) {
    options.push({
      nodeId: selected,
      label: `${selected} (${t("devices.binding.unavailable")})`,
      disabled: true,
    });
  }
  return {
    selected,
    options: [
      {
        nodeId: null,
        label: defaultLabel(new Set(targets.map((target) => target.id))),
        disabled: false,
      },
      ...options,
    ],
    selectable: targets.length > 0 || selected !== null,
  };
}

function findNodeId(nodes: readonly NodeListNode[], query: string): string | undefined {
  try {
    return resolveNodeIdFromCandidates([...nodes], query);
  } catch {
    return undefined;
  }
}
