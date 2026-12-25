import type { PluginCatalogItem, PluginDiscoveryEntry } from "@ui/lib/plugins/index.ts";
import type { PluginCatalogInput } from "../catalog-results";

// Test support only: the entries of ui/src/pages/plugins/catalog-results.test-support.ts.

export function catalogEntry(
  id: string,
  overrides: {
    catalog?: Partial<PluginDiscoveryEntry["catalog"]>;
    local?: Partial<PluginDiscoveryEntry["local"]>;
  } = {},
): PluginDiscoveryEntry {
  return {
    id,
    catalog: {
      name: id,
      summary: `${id} summary`,
      author: "openclaw",
      official: true,
      categories: ["tools"],
      downloads: 1_200,
      ...overrides.catalog,
    },
    local: {
      present: false,
      installed: false,
      enabled: false,
      state: "not-installed",
      action: "install",
      ...overrides.local,
    },
  };
}

export const INSTALLED = {
  present: true,
  installed: true,
  enabled: true,
  state: "enabled",
  action: "manage",
} as const;

export function inventoryItem(overrides: Partial<PluginCatalogItem> = {}): PluginCatalogItem {
  return {
    id: "inventory-plugin",
    name: "Inventory plugin",
    kind: ["tool"],
    origin: "global",
    installed: true,
    enabled: true,
    state: "enabled",
    ...overrides,
  };
}

export function catalogInput(
  discovery: Partial<PluginCatalogInput["discovery"]> = {},
  overrides: Partial<Omit<PluginCatalogInput, "discovery">> = {},
): PluginCatalogInput {
  return {
    connected: true,
    busy: {},
    messages: {},
    installProgress: new Map(),
    ...overrides,
    discovery: {
      result: { items: [catalogEntry("tool")] },
      hasCurrentResult: discovery.result !== null,
      reads: { browse: null, categories: null, more: null },
      error: null,
      remoteError: null,
      categoriesError: null,
      continuablePreviews: [],
      categories: [
        {
          slug: "channels",
          label: "Channels",
          description: "Channels",
          icon: "message-circle",
          order: 0,
        },
        { slug: "tools", label: "Tools", description: "Tools", icon: "wrench", order: 1 },
      ],
      featured: [catalogEntry("featured")],
      trending: [catalogEntry("trending")],
      loadMoreError: null,
      intent: "all",
      category: null,
      query: "",
      ...discovery,
    },
  };
}
