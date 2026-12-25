import { computed, signal } from "@angular/core";
import { isKnownCoreToolId } from "@openclaw-src/agents/tool-catalog.ts";
import { createToolPolicyMatcher } from "@openclaw-src/agents/tool-policy-match.ts";
import { normalizeToolPolicyName } from "@openclaw-src/agents/tool-policy-shared.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import type { PluginCatalogItem } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { PluginsPageDetail } from "@ui/pages/plugins/plugins-page-model.ts";

registerEnglishCatalog(registerPluginManagementEnglish);

const normalize = (value: string) => value.trim().toLocaleLowerCase().normalize("NFC");

/** The installed plugins by name, and the search over them. */
export function createInstalledPlugins(plugins: () => readonly PluginCatalogItem[] | undefined) {
  const query = signal("");
  const search = computed(() => normalize(query()));
  const rows = computed(() =>
    (plugins() ?? [])
      .filter(
        ({ description, id, installed, name, packageName }) =>
          installed &&
          (!search() ||
            [name, id, description, packageName].some(
              (value) => value !== undefined && normalize(value).includes(search()),
            )),
      )
      .toSorted((left, right) => left.name.localeCompare(right.name)),
  );
  return {
    query: query.asReadonly(),
    setQuery: (value: string) => query.set(value),
    rows,
    emptyText: computed(() =>
      rows().length === 0
        ? t(query() ? "pluginsPage.noSettingsMatches" : "pluginsPage.noInstalled")
        : null,
    ),
  };
}

type PluginTool = NonNullable<PluginsPageDetail["tools"]>[number];

export type PluginToolRow = {
  tool: PluginTool;
  name: string;
  /** Null for tools that a rule of this plugin cannot address, or without permission. */
  access: {
    /** The rule names the plugin, a group or a pattern, so one tool cannot be allowed here. */
    blockedByRule: boolean;
    /** Undefined until the rules are known. */
    allowed: boolean | undefined;
  } | null;
};

/**
 * Tools and whether a rule blocks each. A tool named like a core tool or a plugin has no switch:
 * its name in the block list would also block the other one.
 */
export function describePluginTools(params: {
  pluginId: string;
  plugins: readonly Pick<PluginCatalogItem, "id">[];
  tools: readonly PluginTool[];
  /** Undefined when the visitor cannot change the rules, null until they are known. */
  blocks: readonly string[] | null | undefined;
}): PluginToolRow[] {
  const { blocks, pluginId, plugins, tools } = params;
  const labels = Map.groupBy(tools, (tool) => tool.label);
  return tools.map((tool) => {
    const { label } = tool;
    const shared = label !== tool.id && (labels.get(label)?.length ?? 0) > 1;
    const id = normalizeToolPolicyName(tool.id);
    const addressable =
      blocks !== undefined &&
      /^[a-z0-9_-]+$/iu.test(tool.id) &&
      !isKnownCoreToolId(id) &&
      !plugins.some((plugin) => plugin.id.toLowerCase() === id);
    const isOwn = (entry: string) => normalizeToolPolicyName(entry) === id;
    const others = blocks?.filter((entry) => !isOwn(entry)) ?? [];
    return {
      tool,
      name: shared ? `${label} (${tool.id})` : label,
      access: addressable
        ? {
            blockedByRule:
              others.some((entry) =>
                ["group:plugins", pluginId.toLowerCase()].includes(normalizeToolPolicyName(entry)),
              ) || !createToolPolicyMatcher({ deny: others })(id),
            allowed: blocks ? !blocks.some(isOwn) : undefined,
          }
        : null,
    };
  });
}
