import { computed } from "@angular/core";
import { normalizeToolPolicyName } from "@openclaw-src/agents/tool-policy-shared.ts";
import type { ToolsEffectiveEntry, ToolsEffectiveResult } from "@ui/api/types.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerToolDiagnosticsEnglish } from "@ui/i18n/locales/en-tool-diagnostics.ts";
import { resolveAgentConfig } from "@ui/lib/agents/display.ts";
import { resolveToolProfileOptions, resolveToolSections } from "@ui/lib/agents/tool-catalog.ts";
import { agentToolSettingsPolicy } from "@ui/lib/agents/tool-settings-policy.ts";
import { resolveAgentConfigEntryTarget } from "@ui/lib/config/config-state-model.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { i18nRevision, t } from "@ui/lib/reactive/i18n.ts";
import type { AgentsPageView } from "./agents-page-state";

registerSettingsEnglish();
registerToolDiagnosticsEnglish();

const MAX_LISTED_TOOLS = 12;
const GROUP_PREVIEW_SIZE = 4;
const SETTING_PREFIX = "agent.tools.access.";

export type AgentConfigState = {
  configLoading: boolean;
  configSaving: boolean;
  configDirty: boolean;
  canUpdateConfig: boolean;
};

export type AgentToolAccessInput = AgentConfigState &
  Pick<
    AgentsPageView["tools"],
    | "catalog"
    | "effectiveTools"
    | "onMachinesChange"
    | "onOverridesChange"
    | "onProfileChange"
    | "onRetryCatalog"
    | "rawDraftPending"
    | "runtimeSessionMatchesSelectedAgent"
  > & {
    agentId: string;
    configForm: Record<string, unknown> | null;
    canReadConfig: boolean;
  };

type ToolAccessReport = NonNullable<ToolsEffectiveResult["toolAccess"]>;
type ToolAccessEntry = ToolAccessReport["tools"][number];
type ProfileEntry = ToolAccessReport["profiles"][number];

export function toolAnchorId(toolId: string): string {
  return `agent-tool-${normalizeToolPolicyName(toolId).replace(/[^a-z0-9_-]+/gu, "-")}`;
}

function sourceLabel(tool: {
  source?: "core" | "plugin" | "channel" | "mcp";
  pluginId?: string;
  channelId?: string;
}): string {
  switch (tool.source) {
    case "plugin":
      return tool.pluginId
        ? t("agentTools.plugin", { id: tool.pluginId })
        : t("agentTools.pluginSource");
    case "channel":
      return tool.channelId
        ? t("agentTools.channelSource", { id: tool.channelId })
        : t("agentTools.channel");
    case "mcp":
      return "MCP";
    default:
      return t("agentTools.builtIn");
  }
}

/** Where a tool profile comes from: the base first, then the one an agent sets over it. */
export function profileInheritance(profiles: readonly ProfileEntry[]) {
  const isBase = ({ source }: ProfileEntry) =>
    source === "tools.profile" || source.endsWith(".tools.profile");
  return [
    { entries: profiles.filter(isBase), suffix: "" as const },
    { entries: profiles.filter((entry) => !isBase(entry)), suffix: "Provider" as const },
  ].flatMap(({ entries, suffix }) => {
    const shared = entries.find((entry) => entry.source.startsWith("tools."));
    const own = entries.find((entry) => !entry.source.startsWith("tools."));
    const root = shared ?? own;
    if (!root) {
      return [];
    }
    return [
      {
        ...root,
        label: t(`agentTools.profile${shared ? "Global" : "Agent"}${suffix}`),
        override:
          shared && own ? { ...own, label: t(`agentTools.profileAgent${suffix}Override`) } : null,
      },
    ];
  });
}

function policyDetails(diagnostic: ToolAccessEntry, report: ToolAccessReport) {
  return {
    checked: t(
      report.checked === "live-session" ? "agentTools.checkedLive" : "agentTools.checkedLocal",
    ),
    reasons: diagnostic.reasons.map(({ label, source }) => ({
      label: formatUiExternalText(label),
      source,
    })),
    profiles: profileInheritance(report.profiles),
  };
}

const STATUS_LABELS = new Map([
  ["excluded", "agentTools.off"],
  ["allowed", "agentTools.allowedByConfig"],
  ["unavailable", "agentTools.notListed"],
  ["available", "agentTools.inPreview"],
]);

function availabilityText(
  diagnostic: ToolAccessEntry | undefined,
  listed: ToolsEffectiveEntry | undefined,
): string {
  if (listed) {
    return listed.deniedBySession
      ? t("agentTools.sessionRestricted")
      : t("agentTools.previewVia", { source: sourceLabel(listed) });
  }
  return (
    diagnostic?.reasons.map(({ label }) => formatUiExternalText(label)).join(" · ") ||
    t((diagnostic && STATUS_LABELS.get(diagnostic.status)) ?? "agentTools.notListed")
  );
}

/** Which tools and machines an agent may use, and what its current session really has. */
export function createAgentToolAccess(input: () => AgentToolAccessInput) {
  const config = computed(() => resolveAgentConfig(input().configForm, input().agentId));
  const agentTools = computed(() => config().entry?.tools ?? {});
  const globalTools = computed(() => config().globalTools ?? {});
  const profile = computed(() => agentTools().profile ?? globalTools().profile ?? "full");
  const hasAllow = (tools: { allow?: unknown }) =>
    Array.isArray(tools.allow) && tools.allow.length > 0;

  const hasConfig = computed(() => input().canReadConfig && input().configForm !== null);
  const canWrite = computed(
    () => hasConfig() && input().canUpdateConfig && !input().rawDraftPending,
  );
  const settled = computed(() => !input().configLoading && !input().configSaving);
  /** An explicit allowlist names every tool, so single switches would not mean anything. */
  const canEdit = computed(() => canWrite() && !hasAllow(agentTools()));

  const catalogRead = computed(() => input().catalog);
  const catalogPending = computed(() => catalogRead().pending);
  const editable = computed(() => canEdit() && settled() && !catalogPending());
  const machinesEditable = computed(() => canWrite() && settled());
  const catalogFailed = computed(() => Boolean(catalogRead().error));
  const catalog = computed(() => catalogRead().result);
  const policy = computed(() => agentToolSettingsPolicy(globalTools(), agentTools(), catalog()));
  // The catalog helpers translate their labels without telling the signals about it.
  const catalogSections = computed(() => {
    i18nRevision();
    return resolveToolSections(catalog());
  });
  const toolIds = computed(() =>
    catalogSections().flatMap((section) => section.tools.map((tool) => tool.id)),
  );
  const enabledCount = computed(
    () => toolIds().filter((toolId) => policy().resolve(toolId).allowed).length,
  );

  const effective = computed(() => input().effectiveTools);
  const previewState = computed(
    (): {
      status: "otherAgent" | "previewLoading" | "previewUnavailable" | "previewNotLoaded" | null;
      empty: "switchAgent" | "loadingPreview" | "previewError" | "previewNotLoaded" | null;
      result: ToolsEffectiveResult | null;
    } => {
      if (!input().runtimeSessionMatchesSelectedAgent) {
        return { status: "otherAgent", empty: "switchAgent", result: null };
      }
      const { result, pending, failed } = effective();
      if (failed) {
        return { status: "previewUnavailable", empty: "previewError", result: null };
      }
      if (pending) {
        return { status: "previewLoading", empty: "loadingPreview", result };
      }
      return result
        ? { status: null, empty: null, result }
        : { status: "previewNotLoaded", empty: "previewNotLoaded", result };
    },
  );
  const previewResult = computed(() => previewState().result);
  const previewTools = computed(() => {
    const result = previewResult();
    const listed = (result?.groups ?? []).flatMap((group) => group.tools);
    return {
      listed: new Map(listed.map((tool) => [normalizeToolPolicyName(tool.id), tool])),
      available: [
        ...new Map(
          listed
            .filter((tool) => !tool.deniedBySession)
            .map((tool) => [normalizeToolPolicyName(tool.id), tool]),
        ).values(),
      ],
      diagnostics: new Map(
        result?.toolAccess?.tools.map((tool) => [normalizeToolPolicyName(tool.id), tool]),
      ),
    };
  });
  const previewStatus = computed(() => {
    const { status } = previewState();
    return status ? t(`agentTools.${status}`) : null;
  });
  /** A preview that is missing or older than the draft says nothing about a tool. */
  const unverified = computed(
    () => previewStatus() ?? (input().configDirty ? t("agentTools.unsavedAvailability") : null),
  );

  const sections = computed(() =>
    catalogSections().map((section) => {
      const tools = section.tools
        .toSorted((left, right) => left.label.localeCompare(right.label))
        .map((tool) => {
          const { allowed, baseAllowed, blocked, denied, inherited } = policy().resolve(tool.id);
          const key = normalizeToolPolicyName(tool.id);
          const diagnostic = previewTools().diagnostics.get(key);
          const report = previewResult()?.toolAccess;
          const source = tool.source ?? section.source;
          const pluginId = tool.pluginId ?? section.pluginId;
          const origin =
            source === "plugin" && pluginId
              ? t("agentTools.plugin", { id: pluginId })
              : t("agentTools.builtIn");
          return {
            id: tool.id,
            anchorId: toolAnchorId(tool.id),
            settingId: `${SETTING_PREFIX}${tool.id}`,
            label: tool.label,
            description: tool.description,
            allowed,
            /** Null when this agent cannot change the tool. */
            toggle:
              canEdit() && !blocked
                ? {
                    disabled: !editable(),
                    label: t(allowed ? "agentTools.disableNamed" : "agentTools.enableNamed", {
                      name: tool.label,
                    }),
                  }
                : null,
            globalStatus: blocked
              ? t("agentTools.blockedGlobally")
              : inherited
                ? t("agentTools.allowedGlobally")
                : null,
            access: t(
              denied
                ? "agentTools.disabledByOverride"
                : !allowed
                  ? "agentTools.notIncluded"
                  : baseAllowed
                    ? "agentTools.enabledByProfile"
                    : "agentTools.enabledByOverride",
            ),
            source: tool.optional ? `${origin} · ${t("agentTools.optional")}` : origin,
            defaultProfiles: tool.defaultProfiles ?? [],
            availability:
              unverified() ?? availabilityText(diagnostic, previewTools().listed.get(key)),
            policy:
              !unverified() && diagnostic && report ? policyDetails(diagnostic, report) : null,
          };
        });
      return {
        id: section.id,
        label: section.label,
        plugin:
          section.source === "plugin" && section.pluginId
            ? t("agentTools.plugin", { id: section.pluginId })
            : null,
        enabled: tools.filter((tool) => tool.allowed).length,
        preview: tools.slice(0, GROUP_PREVIEW_SIZE).map((tool) => tool.label),
        more: Math.max(0, tools.length - GROUP_PREVIEW_SIZE),
        tools,
      };
    }),
  );

  function change(ids: string[], enabled: boolean): void {
    if (editable()) {
      const { alsoAllow, deny } = policy().change(ids, enabled);
      input().onOverridesChange(input().agentId, alsoAllow, deny);
    }
  }

  const allowedMachines = computed(() => agentTools().exec?.allowMachines);
  const isSaved = (name: string) => Object.hasOwn(config().ssh ?? {}, name);

  return {
    hasConfig,
    canEdit,
    editable,
    profile,
    profileSource: computed(() =>
      t(
        agentTools().profile
          ? "agentTools.profileSourceAgent"
          : globalTools().profile
            ? "agentTools.profileSourceGlobal"
            : "agentTools.profileSourceDefault",
      ),
    ),
    profileOptions: computed(() => {
      i18nRevision();
      return resolveToolProfileOptions(catalog());
    }),
    /** Null takes the profile of the defaults and keeps an allowlist. */
    chooseProfile(id: string | null): void {
      if (editable()) {
        input().onProfileChange(input().agentId, id, id !== null);
      }
    },
    enabled: computed(() => ({ count: enabledCount(), total: toolIds().length })),
    setAll: (enabled: boolean) => change(toolIds(), enabled),
    toggle(toolId: string, enabled: boolean): void {
      if (!policy().resolve(toolId).blocked) {
        change([toolId], enabled);
      }
    },
    /** Why the switches are missing or incomplete. */
    notices: computed(() => {
      const { configForm, agentId, rawDraftPending } = input();
      const notices: { text: string; path?: string }[] = [];
      if (hasAllow(agentTools())) {
        const path = resolveAgentConfigEntryTarget(configForm, agentId)?.path;
        notices.push({
          text: t("agentTools.explicitAllowlist"),
          ...(path ? { path: [...path, "tools", "allow"].join(".") } : {}),
        });
      }
      if (hasAllow(globalTools())) {
        notices.push({ text: t("agentTools.globalAllowlist"), path: "tools.allow" });
      }
      if (rawDraftPending) {
        notices.push({ text: t("configView.rawDraftBlocksApply") });
      }
      if (catalogFailed()) {
        notices.push({ text: t("agentTools.catalogFallback") });
      }
      return notices;
    }),
    catalog: {
      pending: catalogPending,
      failed: catalogFailed,
      retry: () => input().onRetryCatalog(),
    },
    sections,
    /** The group to open for a tool, given its anchor or its settings address. */
    locate(target: string): { sectionId: string; toolId: string } | null {
      for (const section of sections()) {
        const tool = section.tools.find(
          ({ anchorId, settingId }) => anchorId === target || settingId === target,
        );
        if (tool) {
          return { sectionId: section.id, toolId: tool.id };
        }
      }
      return null;
    },
    preview: computed(() => {
      const { empty, result, status } = previewState();
      const { available } = previewTools();
      return {
        status: previewStatus(),
        loading: status === "previewLoading",
        /** Replaces the list. An older list stays while a new one loads. */
        message:
          empty && !result
            ? t(`agentTools.${empty}`)
            : available.length === 0
              ? t("agentTools.emptyPreview")
              : null,
        count: status ? null : available.length,
        notices: status
          ? []
          : (result?.notices ?? []).map(({ message, severity }) => ({
              warning: severity === "warning",
              text: formatUiExternalText(message),
            })),
        tools: available.slice(0, MAX_LISTED_TOOLS).map((tool) => ({
          id: tool.id,
          anchorId: toolAnchorId(tool.id),
          label: tool.label,
          source: sourceLabel(tool),
        })),
        more: Math.max(0, available.length - MAX_LISTED_TOOLS),
      };
    }),
    machines: {
      editable: machinesEditable,
      restricted: computed(() => allowedMachines() !== undefined),
      hint: computed(() => {
        const allowed = allowedMachines();
        return t(
          allowed === undefined
            ? "agentTools.sshAllHint"
            : allowed.some(isSaved)
              ? "agentTools.sshSelectedHint"
              : "agentTools.sshNone",
        );
      }),
      /** Includes allowed machines that were removed, so they can be switched off. */
      rows: computed(() => {
        const allowed = allowedMachines();
        return allowed === undefined
          ? []
          : [...new Set([...Object.keys(config().ssh ?? {}), ...allowed])]
              .toSorted()
              .map((name) => ({ name, allowed: allowed.includes(name), removed: !isSaved(name) }));
      }),
      restrict(selectedOnly: boolean): void {
        if (machinesEditable() && selectedOnly !== (allowedMachines() !== undefined)) {
          input().onMachinesChange(input().agentId, selectedOnly ? [] : undefined);
        }
      },
      toggle(name: string, enabled: boolean): void {
        const allowed = allowedMachines();
        if (machinesEditable() && allowed) {
          const others = allowed.filter((entry) => entry !== name);
          input().onMachinesChange(input().agentId, enabled ? [...others, name] : others);
        }
      },
    },
  };
}

export type AgentToolAccess = ReturnType<typeof createAgentToolAccess>;
