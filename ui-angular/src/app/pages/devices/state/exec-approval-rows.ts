import type { NodeListNode } from "@openclaw-src/shared/node-list-types.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { clampText, formatRelativeTimestamp } from "@ui/lib/format.ts";
import {
  isNativeExecApprovalsSnapshot,
  type ExecApprovalsFile,
  type ExecApprovalsResolvedDefaults,
  type NativeExecApprovalsSnapshot,
} from "@ui/lib/nodes/page-operations.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { gatewayCommandDefaults } from "@ui/pages/config/gateway-command-defaults.ts";
import { resolveGatewayExecPolicy } from "@ui/pages/config/security-model.ts";
import {
  agentDisplayName,
  resolveConfigAgents,
  resolveNodeTargets,
  type NodeTarget,
} from "./config-targets";
import type { DevicesExecApprovals } from "./devices-page.store";

registerEnglishCatalog(registerDevicesEnglish);

const SECURITY_OPTIONS = [
  { value: "deny", labelKey: "devices.execApprovals.options.deny" },
  { value: "allowlist", labelKey: "devices.execApprovals.options.allowlist" },
  { value: "full", labelKey: "devices.execApprovals.options.full" },
] as const;
const ASK_OPTIONS = [
  { value: "off", labelKey: "devices.execApprovals.options.off" },
  { value: "on-miss", labelKey: "devices.execApprovals.options.onMiss" },
  { value: "always", labelKey: "devices.execApprovals.options.always" },
] as const;
const POLICY_FIELDS = [
  { key: "security", values: SECURITY_OPTIONS, hintKey: null },
  { key: "ask", values: ASK_OPTIONS, hintKey: null },
  {
    key: "askFallback",
    values: SECURITY_OPTIONS,
    hintKey: "devices.execApprovals.promptUnavailable",
  },
] as const;

type PolicyField = (typeof POLICY_FIELDS)[number];
type StoredAgent = NonNullable<ExecApprovalsFile["agents"]>[string];
type FormPath = readonly (string | number)[];

export type PolicyFieldRow = {
  key: PolicyField["key"];
  path: FormPath;
  title: string;
  hint: string | null;
  /** Null while the agent uses the default. */
  value: string | null;
  /** Null value: use the default. Choosing it removes the stored value. */
  options: readonly { value: string | null; label: string }[];
};

export type AutoAllowRow = {
  path: FormPath;
  checked: boolean;
  /** Text of the action that removes the agent's own value, when it has one. */
  resetLabel: string | null;
};

export type AllowlistRow = {
  path: FormPath;
  removePath: FormPath;
  pattern: string;
  meta: string[];
};

export type AgentPolicyRow = {
  id: string;
  name: string;
  summary: string[];
  fields: readonly PolicyFieldRow[];
  autoAllow: AutoAllowRow;
  allowlist: {
    /** Writing a longer list here adds a pattern. */
    path: FormPath;
    entries: readonly AllowlistRow[];
    stored: NonNullable<StoredAgent["allowlist"]>;
    /** Everything is denied, so the patterns have no effect. */
    inactive: boolean;
  };
};

export type ExecPolicyForm = {
  defaults: { summary: string[]; fields: readonly PolicyFieldRow[]; autoAllow: AutoAllowRow };
  agents: readonly AgentPolicyRow[];
};

export type ExecApprovalsView = {
  targets: readonly NodeTarget[];
  target: "gateway" | "node";
  /** Null for the gateway, and while no available node is chosen. */
  targetNodeId: string | null;
  targetReady: boolean;
  gatewayDefaults: ReturnType<typeof gatewayCommandDefaults> | null;
  /** The host enforces its own policy, which is shown but not edited here. */
  native: NativeExecApprovalsSnapshot | null;
  form: ExecPolicyForm | null;
  /** The last read failed. A form that is shown is still the last good one. */
  loadError: string | null;
  saveError: string | null;
  saved: boolean;
  /** Fields cannot be edited now. */
  disabled: boolean;
  canSave: boolean;
};

export function resolveExecApprovals(input: {
  approvals: DevicesExecApprovals;
  target: { kind: "gateway" | "node"; nodeId?: string | null };
  nodes: readonly NodeListNode[];
  config: Readonly<Record<string, unknown>> | null;
  savedConfig: Record<string, unknown> | null;
  connected: boolean;
  canAdmin: boolean;
}): ExecApprovalsView {
  const { approvals } = input;
  const snapshot = approvals.execApprovalsSnapshot;
  const native = isNativeExecApprovalsSnapshot(snapshot) ? snapshot : null;
  const file = snapshot && !isNativeExecApprovalsSnapshot(snapshot) ? snapshot : null;
  const form = native ? null : (approvals.execApprovalsForm ?? file?.file ?? null);
  const targets = resolveNodeTargets(input.nodes, [
    "system.execApprovals.get",
    "system.execApprovals.set",
  ]);
  const { kind } = input.target;
  const targetNodeId =
    kind === "node" ? (targets.find((node) => node.id === input.target.nodeId)?.id ?? null) : null;
  const targetReady = kind === "gateway" || targetNodeId !== null;
  const {
    execApprovalsDirty: dirty,
    execApprovalsSaving: saving,
    execApprovalsError: error,
  } = approvals;
  const disabled = !input.connected || !input.canAdmin || saving || approvals.execApprovalsLoading;
  const editing = dirty || saving;
  return {
    targets,
    target: kind,
    targetNodeId,
    targetReady,
    gatewayDefaults:
      kind === "gateway"
        ? gatewayCommandDefaults(
            resolveGatewayExecPolicy(input.savedConfig, approvals.gatewayHostDefaults),
          )
        : null,
    native,
    form: form ? policyForm(form, file?.resolvedDefaults, input.config) : null,
    loadError: editing ? null : (error ?? null),
    saveError: editing ? (error ?? null) : null,
    saved: Boolean(approvals.execApprovalsSavedNotice) && !editing && !error,
    disabled,
    canSave: !disabled && dirty && targetReady,
  };
}

function policyForm(
  form: ExecApprovalsFile,
  reported: ExecApprovalsResolvedDefaults | undefined,
  config: Readonly<Record<string, unknown>> | null,
): ExecPolicyForm {
  const defaults = resolveDefaults(form, reported, false);
  const inherited = resolveDefaults(form, reported, true);
  return {
    defaults: {
      summary: POLICY_FIELDS.slice(0, 2).map((field) =>
        fieldSummary(fieldTitle(field), optionLabel(field, defaults[field.key])),
      ),
      fields: POLICY_FIELDS.map((field) => ({
        ...fieldRow(field, ["defaults"]),
        value: defaults[field.key],
        options: fieldOptions(field),
      })),
      autoAllow: {
        path: ["defaults", "autoAllowSkills"],
        checked: defaults.autoAllowSkills,
        resetLabel: null,
      },
    },
    agents: listPolicyAgents(config, form).map((agent) =>
      agentPolicy(agent, form.agents?.[agent.id], inherited),
    ),
  };
}

function agentPolicy(
  agent: PolicyAgent,
  stored: StoredAgent | undefined,
  inherited: ExecApprovalsResolvedDefaults,
): AgentPolicyRow {
  const base = ["agents", agent.id];
  const listPath = [...base, "allowlist"];
  const entries = stored?.allowlist ?? [];
  return {
    id: agent.id,
    name: agentDisplayName(agent),
    summary: agentSummary(agent, stored),
    fields: POLICY_FIELDS.map((field) => ({
      ...fieldRow(field, base),
      value: storedValue(stored, field) ?? null,
      options: [
        {
          value: null,
          label: t("devices.execApprovals.useDefaultValue", {
            value: optionLabel(field, inherited[field.key]),
          }),
        },
        ...fieldOptions(field),
      ],
    })),
    autoAllow: {
      path: [...base, "autoAllowSkills"],
      checked: stored?.autoAllowSkills ?? inherited.autoAllowSkills,
      resetLabel:
        typeof stored?.autoAllowSkills === "boolean"
          ? t("devices.execApprovals.useDefaultValue", {
              value: toggleLabel(inherited.autoAllowSkills),
            })
          : null,
    },
    allowlist: {
      path: listPath,
      stored: entries,
      inactive: (stored?.security ?? inherited.security) === "deny",
      entries: entries.map((entry, index) => ({
        path: [...listPath, index, "pattern"],
        removePath: entries.length <= 1 ? listPath : [...listPath, index],
        pattern: entry.pattern ?? "",
        meta: [
          ...(entry.lastUsedAt
            ? [
                t("devices.execApprovals.lastUsed", {
                  time: formatRelativeTimestamp(entry.lastUsedAt),
                }),
              ]
            : []),
          ...(entry.lastUsedCommand ? [clampText(entry.lastUsedCommand, 120)] : []),
          ...(entry.lastResolvedPath ? [clampText(entry.lastResolvedPath, 120)] : []),
        ],
      })),
    },
  };
}

type PolicyAgent = { id: string; name?: string; isDefault?: boolean };

function listPolicyAgents(
  config: Readonly<Record<string, unknown>> | null,
  form: ExecApprovalsFile,
): PolicyAgent[] {
  const agents = new Map<string, PolicyAgent>(
    resolveConfigAgents(config).map((agent) => [agent.id, agent]),
  );
  for (const id of Object.keys(form.agents ?? {})) {
    if (!agents.has(id)) {
      agents.set(id, { id });
    }
  }
  if (agents.size === 0) {
    agents.set("main", { id: "main", isDefault: true });
  }
  const label = (agent: PolicyAgent) => (agent.name?.trim() ? agent.name : agent.id);
  return [...agents.values()].toSorted(
    (left, right) =>
      Number(Boolean(right.isDefault)) - Number(Boolean(left.isDefault)) ||
      label(left).localeCompare(label(right)),
  );
}

/** The "*" agent sets what named agents inherit, on top of the file's own defaults. */
function resolveDefaults(
  form: ExecApprovalsFile,
  reported: ExecApprovalsResolvedDefaults | undefined,
  includeWildcard: boolean,
): ExecApprovalsResolvedDefaults {
  const values = {
    ...reported,
    ...definedValues(form.defaults),
    ...(includeWildcard ? definedValues(form.agents?.["*"]) : {}),
  };
  return {
    security: knownSecurity(values.security),
    ask: ASK_OPTIONS.find((option) => option.value === values.ask)?.value ?? "on-miss",
    askFallback: knownSecurity(values.askFallback),
    autoAllowSkills: values.autoAllowSkills ?? false,
  };
}

function definedValues(
  values: Partial<ExecApprovalsResolvedDefaults> | undefined,
): Partial<ExecApprovalsResolvedDefaults> {
  const { security, ask, askFallback, autoAllowSkills } = values ?? {};
  return {
    ...(security == null ? {} : { security }),
    ...(ask == null ? {} : { ask }),
    ...(askFallback == null ? {} : { askFallback }),
    ...(autoAllowSkills == null ? {} : { autoAllowSkills }),
  };
}

/** An unknown value is shown as the strictest one. */
function knownSecurity(value: string | undefined): ExecApprovalsResolvedDefaults["security"] {
  return SECURITY_OPTIONS.find((option) => option.value === value)?.value ?? "deny";
}

function agentSummary(agent: PolicyAgent, stored: StoredAgent | undefined): string[] {
  const changes = POLICY_FIELDS.flatMap((field) => {
    const value = storedValue(stored, field);
    return value === undefined ? [] : [fieldSummary(fieldTitle(field), optionLabel(field, value))];
  });
  if (typeof stored?.autoAllowSkills === "boolean") {
    changes.push(
      fieldSummary(t("devices.execApprovals.autoAllowSkills"), toggleLabel(stored.autoAllowSkills)),
    );
  }
  const patterns = stored?.allowlist?.length ?? 0;
  if (patterns > 0) {
    changes.push(
      patterns === 1
        ? t("devices.execApprovals.onePattern")
        : t("devices.execApprovals.patterns", { count: String(patterns) }),
    );
  }
  return [
    ...(agent.isDefault ? [t("devices.binding.defaultAgent")] : []),
    ...(changes.length > 0 ? changes : [t("devices.execApprovals.usesDefaults")]),
  ];
}

function storedValue(stored: StoredAgent | undefined, field: PolicyField): string | undefined {
  const value: unknown = stored?.[field.key];
  return typeof value === "string" ? value : undefined;
}

const fieldRow = (field: PolicyField, base: readonly string[]) => ({
  key: field.key,
  path: [...base, field.key],
  title: fieldTitle(field),
  hint: field.hintKey ? t(field.hintKey) : null,
});

const fieldOptions = (field: PolicyField) =>
  field.values.map(({ value, labelKey }) => ({ value, label: t(labelKey) }));

function optionLabel(field: PolicyField, value: string): string {
  const option = field.values.find((candidate) => candidate.value === value);
  return option ? t(option.labelKey) : value;
}

const fieldTitle = (field: PolicyField) => t(`devices.execApprovals.${field.key}`);

const fieldSummary = (title: string, value: string) =>
  t("devices.execApprovals.fieldValue", { field: title, value });

const toggleLabel = (value: boolean) =>
  t(value ? "devices.execApprovals.options.on" : "devices.execApprovals.options.off");
