import {
  PLUGIN_DECLARED_SURFACE_GROUPS,
  type PluginDeclaredSurfaceGroup,
} from "@ui/../../packages/gateway-protocol/src/schema/plugin-declared-surface-groups.ts";
import type {
  PluginDeclaredSurface,
  PluginHookGrant,
  PluginInspectSource,
  PluginOperatorGrants,
  PluginsInspectResult,
} from "@ui/lib/plugins/index.ts";
import { t } from "@ui/lib/reactive/i18n.ts";

/** One line of the dialog: what a plugin declares or may do. */
export type ConsentRow = {
  readonly label: string;
  readonly value: string;
  /** Names of things in the code of the plugin. */
  readonly code?: boolean;
  readonly warning?: boolean;
  readonly description?: string;
  readonly hint?: string;
};

const GROUP_LABELS = {
  channels: "pluginsPage.categoryChannels",
  providers: "pluginsPage.categoryProviders",
  tools: "pluginsPage.categoryTools",
  contracts: "pluginConsent.contracts",
  hooks: "pluginConsent.hooks",
  mcpServers: "pluginConsent.mcpServers",
  cliCommands: "pluginConsent.cliCommands",
  cliBackends: "pluginConsent.cliBackends",
  skills: "pluginConsent.skills",
  dangerousConfigFlags: "pluginConsent.dangerousFlags",
} as const satisfies Record<PluginDeclaredSurfaceGroup, string>;

/** `widened`: what came since the last acceptance, all of it marked. */
export function capabilityRows(
  surface: Partial<PluginDeclaredSurface>,
  widened = false,
): ConsentRow[] {
  return PLUGIN_DECLARED_SURFACE_GROUPS.flatMap((group) => {
    const items = surface[group];
    return items?.length && (widened || group !== "dangerousConfigFlags")
      ? [{ label: t(GROUP_LABELS[group]), value: items.join(", "), code: true, warning: widened }]
      : [];
  });
}

/** What the manifest says; `empty` when it says nothing. */
export function declaredRows(declared: PluginDeclaredSurface): {
  empty: boolean;
  rows: ConsentRow[];
} {
  const rows = capabilityRows(declared);
  return {
    empty: rows.length === 0,
    rows: [
      ...rows,
      ...(declared.hooks.length === 0
        ? [{ label: t("pluginConsent.hooks"), value: t("pluginConsent.runtimeHooks") }]
        : []),
      ...(declared.dangerousConfigFlags.length > 0
        ? [
            {
              label: t("pluginConsent.dangerousFlags"),
              value: declared.dangerousConfigFlags.join(", "),
              code: true,
              warning: true,
            },
          ]
        : []),
    ],
  };
}

function grantValue(grant: PluginHookGrant, on: string, off: string): string {
  const origin =
    grant.configured === undefined ? "pluginConsent.grantDefault" : "pluginConsent.grantConfigured";
  return `${t(grant.effective ? on : off)} ${t(origin)}`;
}

function overrideValue(key: string, allowed: boolean | undefined): string | undefined {
  return allowed === undefined
    ? undefined
    : t(key, { value: t(allowed ? "pluginConsent.allowed" : "pluginConsent.blocked") });
}

function overrideSummary(
  overrides: NonNullable<PluginOperatorGrants["llm"] | PluginOperatorGrants["subagent"]>,
): string {
  const values = [
    overrideValue("pluginConsent.modelOverride", overrides.allowModelOverride),
    overrides.allowedModels?.length
      ? t("pluginConsent.allowedModels", { models: overrides.allowedModels.join(", ") })
      : undefined,
    "allowedCompletionModels" in overrides && overrides.allowedCompletionModels?.length
      ? t("pluginConsent.allowedCompletionModels", {
          models: overrides.allowedCompletionModels.join(", "),
        })
      : undefined,
    "allowAuthProfileOverride" in overrides
      ? overrideValue("pluginConsent.authProfileOverride", overrides.allowAuthProfileOverride)
      : undefined,
    "allowAgentIdOverride" in overrides
      ? overrideValue("pluginConsent.agentIdOverride", overrides.allowAgentIdOverride)
      : undefined,
  ];
  return values.filter(Boolean).join(" · ") || t("pluginConsent.noOverrides");
}

/** What the operator allows the plugin beyond its manifest. */
export function grantRows(grants: PluginOperatorGrants, origin: string | undefined): ConsentRow[] {
  const { allowConversationAccess: conversation, allowPromptInjection } = grants.hooks;
  return [
    {
      label: t("pluginConsent.promptInjection"),
      description: t("pluginConsent.promptInjectionDescription"),
      value: grantValue(allowPromptInjection, "pluginConsent.allowed", "pluginConsent.blocked"),
    },
    {
      label: t("pluginConsent.conversationAccess"),
      value: grantValue(conversation, "pluginConsent.on", "pluginConsent.off"),
      ...(!conversation.effective && conversation.configured === undefined && origin !== "bundled"
        ? { hint: t("pluginConsent.externalAccessHint") }
        : {}),
    },
    ...(["llm", "subagent"] as const).flatMap((key) => {
      const overrides = grants[key];
      const label =
        key === "llm" ? "pluginConsent.modelOverrides" : "pluginConsent.subagentModelOverrides";
      return overrides ? [{ label: t(label), value: overrideSummary(overrides) }] : [];
    }),
  ];
}

const SOURCE_KINDS = {
  bundled: "pluginsPage.included",
  "official-catalog": "pluginsPage.official",
  clawhub: "pluginConsent.sourceClawHub",
  npm: "pluginConsent.sourceNpm",
  git: "pluginConsent.sourceGit",
  path: "pluginConsent.sourcePath",
  archive: "pluginConsent.sourceArchive",
  marketplace: "pluginConsent.sourceMarketplace",
} as const satisfies Record<PluginInspectSource["kind"], string>;

const ORIGINS: ReadonlyMap<string, string> = new Map([
  ["bundled", "pluginsPage.included"],
  ["global", "pluginsPage.global"],
  ["workspace", "pluginsPage.workspace"],
  ["config", "pluginsPage.config"],
  ["official", "pluginsPage.official"],
]);

function originLabel(origin: string | undefined, official: boolean | undefined): string | null {
  if (official) {
    return t("pluginsPage.official");
  }
  const label = origin && ORIGINS.get(origin);
  return label ? t(label) : (origin ?? (official === false ? t("pluginConsent.community") : null));
}

/** Where the plugin comes from, in one line. */
export function sourceSummary(
  inspection: PluginsInspectResult | null,
  official: boolean | undefined,
): string {
  const source = inspection?.source;
  const parts = [
    originLabel(inspection?.plugin.origin, official),
    source ? t(SOURCE_KINDS[source.kind]) : undefined,
    source?.packageName,
  ];
  return [...new Set(parts.filter(Boolean))].join(" · ");
}

/** What pins the files that will run. */
export function provenance(source: PluginInspectSource | undefined) {
  const spec = source?.spec && source.spec !== source.packageName ? source.spec : null;
  if (!source || (!spec && !source.integrity)) {
    return null;
  }
  return {
    spec,
    integrity: source.integrity
      ? {
          value: source.integrity,
          short: `${source.integrity.slice(0, 20)}…`,
          label: t(
            source.integrityKind === "sha256"
              ? "pluginConsent.sha256"
              : source.integrityKind === "git-commit"
                ? "pluginConsent.commit"
                : "pluginConsent.integrity",
          ),
        }
      : null,
  };
}

const TRUST = {
  clean: { label: "pluginConsent.verifiedClean", kind: "ok" },
  "review-recommended": { label: "pluginConsent.reviewRecommended", kind: "warn" },
  "review-required": { label: "pluginConsent.reviewRequired", kind: "warn" },
  blocked: { label: "pluginConsent.trustBlocked", kind: "danger" },
} as const satisfies Record<
  NonNullable<PluginsInspectResult["trust"]>["disposition"],
  { label: string; kind: "ok" | "warn" | "danger" }
>;

export function trustSummary(trust: PluginsInspectResult["trust"]) {
  if (!trust) {
    return null;
  }
  const { kind, label } = TRUST[trust.disposition];
  return {
    kind,
    label: t(label),
    reasons: trust.reasons ?? [],
    checked: trust.checkedAt ? t("pluginConsent.scanDate", { date: trust.checkedAt }) : null,
  };
}
