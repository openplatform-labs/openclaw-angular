import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { PluginCatalogItem } from "@ui/lib/plugins/index.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  DEFAULT_MEMORY_ENGINE_ID,
  resolveMemoryEngineSelection,
  selectedEngineId,
} from "@ui/pages/config/memory-schema.ts";

export type MemoryPluginState = "enabled" | "disabled" | "loading" | "unknown";

/** What the gateway says about its plugins. */
export type MemoryCatalog =
  | { readonly kind: "loading" }
  | { readonly kind: "unavailable" }
  | {
      readonly kind: "ready";
      readonly plugins: readonly PluginCatalogItem[];
      readonly mutationAllowed: boolean;
    };

export function memoryPlugin(
  catalog: MemoryCatalog,
  id: string | null,
): PluginCatalogItem | undefined {
  return catalog.kind === "ready" && id
    ? catalog.plugins.find((plugin) => plugin.id === id)
    : undefined;
}

export function memoryPluginState(catalog: MemoryCatalog, id: string | null): MemoryPluginState {
  if (catalog.kind !== "ready") return catalog.kind === "loading" ? "loading" : "unknown";
  const plugin = memoryPlugin(catalog, id);
  if (!plugin?.installed || plugin.state === "not-installed" || plugin.state === "error") {
    return "unknown";
  }
  return plugin.enabled ? "enabled" : "disabled";
}

export interface MemoryEngineOption {
  /** Empty for "off". */
  readonly value: string;
  readonly label: string;
}

/**
 * The installed engines, the one of OpenClaw first, and "off". The selected one is there also when
 * it is not installed any more. Empty without a catalog, or when there is nothing to choose.
 */
export function memoryEngineOptions(
  catalog: MemoryCatalog,
  selected: string | null,
): readonly MemoryEngineOption[] {
  if (catalog.kind !== "ready") return [];
  const nameOf = (id: string, name: string) =>
    id === DEFAULT_MEMORY_ENGINE_ID ? t("memoryPage.engine.openClawMemory") : name;
  const engines = catalog.plugins
    .filter((plugin) => plugin.installed && plugin.kind?.includes("memory"))
    .map((plugin) => ({ value: plugin.id, label: nameOf(plugin.id, plugin.name) }))
    .toSorted((left, right) => left.label.localeCompare(right.label));
  if (selected && !engines.some(({ value }) => value === selected)) {
    engines.push({
      value: selected,
      label: `${nameOf(selected, selected)} (${t("memoryPage.engine.unavailable")})`,
    });
  }
  if (engines.length === 0) return [];
  const isDefault = ({ value }: MemoryEngineOption) => value === DEFAULT_MEMORY_ENGINE_ID;
  return [
    ...engines.filter(isDefault),
    ...engines.filter((engine) => !isDefault(engine)),
    { value: "", label: t("memoryPage.engine.off") },
  ];
}

/** Whether the gateway can take the notes of Memory Core over to Knowledge with these settings. */
export function canSwitchToKnowledge(
  config: Record<string, unknown>,
  agentId: string,
  catalog: MemoryCatalog,
): boolean {
  const plugins = asNullableRecord(config["plugins"]);
  const entry = asNullableRecord(asNullableRecord(plugins?.["entries"])?.["knowledge"]);
  const settings = asNullableRecord(entry?.["config"]);
  const denied = plugins?.["deny"];
  return (
    /^[a-z]/u.test(agentId) &&
    catalog.kind === "ready" &&
    catalog.mutationAllowed &&
    selectedEngineId(resolveMemoryEngineSelection(config)) === "memory-core" &&
    memoryPluginState(catalog, "memory-core") === "enabled" &&
    memoryPlugin(catalog, "knowledge")?.origin === "bundled" &&
    memoryPluginState(catalog, "knowledge") !== "unknown" &&
    entry?.["enabled"] !== false &&
    !(Array.isArray(denied) && denied.includes("knowledge")) &&
    settings?.["writesEnabled"] !== false &&
    settings?.["operatorRead"] !== false
  );
}
