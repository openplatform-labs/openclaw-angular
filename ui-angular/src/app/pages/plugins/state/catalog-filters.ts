import { computed, linkedSignal, signal } from "@angular/core";
import {
  declaredPluginCapabilities,
  parsePluginCapabilities,
} from "@ui/../../packages/plugin-package-contract/src/capabilities.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  clearPluginDiscoveryFilters,
  pluginDiscoveryFilterCount,
  togglePluginDiscoveryCapability,
  togglePluginDiscoveryOfficial,
  type PluginDiscoverySelection,
} from "@ui/pages/plugins/discovery-selection.ts";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The families a visitor can filter by, in menu order. */
export const PLUGIN_CAPABILITY_FAMILIES = (
  [
    "speechProviders",
    "realtimeTranscriptionProviders",
    "realtimeVoiceProviders",
    "mediaUnderstandingProviders",
    "imageGenerationProviders",
    "videoGenerationProviders",
    "musicGenerationProviders",
    "embeddingProviders",
    "webSearchProviders",
    "webFetchProviders",
    "webContentExtractors",
    "documentExtractors",
    "transcriptSourceProviders",
    "migrationProviders",
  ] as const
).map((family) => ({
  family,
  slug: declaredPluginCapabilities({ [family]: [family] })[0],
}));

type Family = (typeof PLUGIN_CAPABILITY_FAMILIES)[number]["family"];

export type PluginCapabilityOption = {
  slug: string;
  label: string;
  /** Absent for a capability that only an address can select. */
  family?: Family;
  checked: boolean;
};

const normalize = (value: string) => value.toLocaleLowerCase().normalize("NFC");

/** The filters of the plugin catalog. */
export function createPluginCatalogFilters(options: {
  selection: () => PluginDiscoverySelection;
  update: (change: (current: PluginDiscoverySelection) => PluginDiscoverySelection) => void;
}) {
  const query = signal("");
  /** Options stay where they were when the menu opened, so a click does not move them. */
  const pinned = signal<readonly string[]>([]);
  const selected = computed(() => parsePluginCapabilities(options.selection().capabilities));
  const listed = linkedSignal<
    { pinned: readonly string[]; selected: readonly string[] },
    readonly string[]
  >({
    source: () => ({ pinned: pinned(), selected: selected() }),
    computation: (source, previous) => [
      ...new Set([
        ...(previous?.source.pinned === source.pinned ? previous.value : source.pinned),
        ...source.selected,
      ]),
    ],
  });
  const count = computed(() => pluginDiscoveryFilterCount(options.selection()));
  const capabilities = computed(() => {
    const known: Omit<PluginCapabilityOption, "checked">[] = PLUGIN_CAPABILITY_FAMILIES.flatMap(
      ({ family, slug }) =>
        slug ? [{ slug, family, label: t(`pluginsPage.capabilityFamilies.${family}.name`) }] : [],
    );
    const unlisted = listed()
      .filter((slug) => !known.some((option) => option.slug === slug))
      .map((slug) => ({ slug, label: slug }));
    const terms = normalize(query().trim()).split(/\s+/u).filter(Boolean);
    const matches = [...known, ...unlisted]
      .filter((option) =>
        terms.every((term) => normalize(`${option.label} ${option.slug}`).includes(term)),
      )
      .map((option): PluginCapabilityOption => ({
        ...option,
        checked: selected().includes(option.slug),
      }));
    return {
      pinned: matches.filter((option) => pinned().includes(option.slug)),
      rest: matches.filter((option) => !pinned().includes(option.slug)),
    };
  });
  return {
    query: query.asReadonly(),
    setQuery: (value: string) => query.set(value),
    count,
    label: computed(() =>
      count() > 0
        ? t("pluginsPage.filters.labelActive", { count: String(count()) })
        : t("pluginsPage.filters.label"),
    ),
    capabilities,
    emptyText: computed(() => {
      const { pinned: first, rest } = capabilities();
      return first.length + rest.length === 0
        ? t("pluginsPage.filters.noCapabilities", { query: query().trim() })
        : null;
    }),
    officialOnly: computed(() => options.selection().intent === "official"),
    canClear: computed(() => count() > 0),
    /** Call before the menu shows. */
    open(): void {
      query.set("");
      pinned.set([...selected()]);
    },
    toggleCapability: (slug: string) =>
      options.update((current) => togglePluginDiscoveryCapability(current, slug)),
    toggleOfficial: () => options.update(togglePluginDiscoveryOfficial),
    clear(): void {
      if (count() > 0) {
        options.update(clearPluginDiscoveryFilters);
      }
    },
  };
}

export type PluginCatalogFilters = ReturnType<typeof createPluginCatalogFilters>;
