import { computed, effect, linkedSignal } from "@angular/core";
import { comparePluginCatalogEntries } from "@ui/../../packages/plugin-package-contract/src/catalog-order.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { formatUiError, formatUiExternalText } from "@ui/lib/format-error.ts";
import type { PluginCatalogItem, PluginDiscoveryEntry } from "@ui/lib/plugins/index.ts";
import type { PageReadResult } from "@ui/lib/page-request.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { pluginDiscoveryFilterCount } from "@ui/pages/plugins/discovery-selection.ts";
import type { PluginInstallProgress } from "@ui/pages/plugins/install-progress.ts";
import {
  indexInstalledCatalog,
  installedState,
  isPinnedInCategory,
  PLUGIN_PREVIEW_SIZE,
} from "@ui/pages/plugins/plugin-overview-previews.ts";
import type { PluginMutationAction } from "@ui/pages/plugins/plugins-page-model.ts";
import { createSettledRead } from "../../agents/state/settled-read";
import type { PluginDiscoveryState } from "./plugin-discovery";
import type { PluginRowMessage } from "./plugin-row-message";

registerEnglishCatalog(registerPluginManagementEnglish);

export type PluginCatalogInput = {
  discovery: Readonly<PluginDiscoveryState>;
  connected: boolean;
  inventory?: readonly PluginCatalogItem[];
  busy: Readonly<Record<string, PluginMutationAction>>;
  messages: Readonly<Record<string, PluginRowMessage>>;
  installProgress: ReadonlyMap<string, PluginInstallProgress>;
};

export type PluginCatalogSection = {
  id: string;
  title: string;
  items: readonly PluginDiscoveryEntry[];
  /** Places kept free for plugins that are still being read. */
  missing: number;
};

const INSTALL_KEY = "install:";
/** Longer lists are drawn in parts. */
const WINDOWED_FROM = 60;
const PROMOTED = [
  ["featured", "pluginsPage.featuredTitle"],
  ["trending", "pluginsPage.intentTrending"],
] as const;

type Shelves = ReadonlyMap<string, readonly PluginDiscoveryEntry[]>;
const NO_SHELVES: Shelves = new Map();

const sameEntries = (
  left: readonly PluginDiscoveryEntry[],
  right: readonly PluginDiscoveryEntry[],
) => left.length === right.length && left.every((entry, index) => entry === right[index]);

/** Fills the place of a plugin that left a shelf and leaves the others where they are. */
function keepPlaces(
  shelf: PluginDiscoveryEntry[],
  shown: readonly PluginDiscoveryEntry[],
): PluginDiscoveryEntry[] {
  const current = new Map(shelf.map((item) => [item.id, item]));
  const arrivals = shelf.filter((item) => !shown.some(({ id }) => id === item.id));
  const slots = shown.map(({ id }) => current.get(id) ?? arrivals.shift());
  return [...slots.filter((item) => item !== undefined), ...arrivals];
}

/** A read that reports its failure as a value, with the message the state recorded for it. */
function createCatalogRead(
  source: () => Promise<PageReadResult> | null,
  recorded: () => string | null,
) {
  const read = createSettledRead(source);
  return computed(() => {
    const { pending, value } = read();
    const message = pending ? null : value ? formatUiError(value.error) : recorded();
    return { pending, error: message ? formatUiExternalText(message) : null };
  });
}

/** What the plugin catalog lists. Call it in an injection context. */
export function createPluginCatalogResults(input: () => PluginCatalogInput) {
  // The discovery state is one object that changes in place.
  const view = computed(input, { equal: () => false });
  const discovery = computed(() => view().discovery, { equal: () => false });
  const query = computed(() => discovery().query.trim());
  const connected = computed(() => view().connected);
  const grouped = computed(() => {
    const { capabilities, category, intent } = discovery();
    return !query() && intent === "all" && category === null && !capabilities;
  });
  const inventory = computed(() => view().inventory);
  const installed = computed(() => indexInstalledCatalog(inventory()));

  /** Plugins installed from this list stay in it until another list is chosen. */
  const installedHere = linkedSignal<
    { selection: string; keys: readonly string[] },
    { selection: string; ids: ReadonlySet<string> }
  >({
    source: () => {
      const { busy, installProgress, messages } = view();
      const { capabilities, category, intent } = discovery();
      return {
        selection: JSON.stringify([intent, category, capabilities, query()]),
        keys: [...installProgress.keys(), ...Object.keys(busy), ...Object.keys(messages)],
      };
    },
    computation: ({ selection, keys }, previous) => {
      const ids = new Set(previous?.value.selection === selection ? previous.value.ids : []);
      for (const key of keys) {
        if (key.startsWith(INSTALL_KEY)) {
          ids.add(key.slice(INSTALL_KEY.length));
        }
      }
      return { selection, ids };
    },
    equal: (left, right) => left.selection === right.selection && left.ids.size === right.ids.size,
  });
  // A linked signal only follows its source while it is read, and nothing reads it here before
  // the installation has finished.
  effect(() => void installedHere());
  const listable = (plugin: PluginDiscoveryEntry, shelf: string | null) =>
    isPinnedInCategory(plugin, shelf) ||
    installedState(plugin, installed()) === null ||
    installedHere().ids.has(plugin.id);

  const items = computed(() => discovery().result?.items ?? [], { equal: sameEntries });
  const listed = computed(
    () => {
      const { capabilities, category, intent } = discovery();
      return query() || capabilities || intent === "featured"
        ? items()
        : items().filter((plugin) => listable(plugin, category));
    },
    { equal: sameEntries },
  );
  const categories = computed(() =>
    discovery()
      .categories.filter((category) => category.slug !== "other")
      .toSorted((left, right) => left.order - right.order),
  );

  const shelves = linkedSignal<Shelves, Shelves>({
    source: () => {
      if (!grouped() || !connected()) {
        return NO_SHELVES;
      }
      const next = new Map<string, PluginDiscoveryEntry[]>();
      for (const item of items()) {
        for (const slug of item.catalog.categories) {
          if (listable(item, slug)) {
            const shelf = next.get(slug);
            if (shelf) {
              shelf.push(item);
            } else {
              next.set(slug, [item]);
            }
          }
        }
      }
      return next;
    },
    computation: (next, previous) =>
      new Map(
        [...next].map(([slug, shelf]) => [
          slug,
          keepPlaces(
            shelf.toSorted((left, right) => comparePluginCatalogEntries(left, right, slug)),
            previous?.value.get(slug)?.slice(0, PLUGIN_PREVIEW_SIZE) ?? [],
          ),
        ]),
      ),
  });

  const browse = createCatalogRead(
    () => discovery().reads.browse,
    () => discovery().error,
  );
  /** Loaded content stays while the same list is read again. */
  const loading = computed(() => !discovery().hasCurrentResult && browse().pending);
  const phase = computed(() =>
    !connected() ? "disconnected" : loading() ? "loading" : grouped() ? "grouped" : "results",
  );

  const sections = computed((): PluginCatalogSection[] => {
    if (phase() !== "grouped") {
      return [];
    }
    const { continuablePreviews, featured, trending } = discovery();
    const promoted = { featured, trending: trending.filter((plugin) => listable(plugin, null)) };
    return [
      ...PROMOTED.map(([id, title]) => ({ id, title: t(title), items: promoted[id], missing: 0 })),
      ...categories().map(({ label, previewCursor, slug }) => {
        const shelf = shelves().get(slug) ?? [];
        return {
          id: slug,
          title: label,
          items: shelf,
          missing:
            previewCursor && continuablePreviews.includes(slug)
              ? Math.max(0, PLUGIN_PREVIEW_SIZE - shelf.length)
              : 0,
        };
      }),
    ]
      .filter((section) => section.items.length > 0 || section.missing > 0)
      .map((section) => ({ ...section, items: section.items.slice(0, PLUGIN_PREVIEW_SIZE) }));
  });

  const showsResults = computed(() => {
    const { error: recorded, hasCurrentResult } = discovery();
    return phase() === "results" && (hasCurrentResult || !recorded);
  });
  const empty = computed(() => {
    const { continuablePreviews, remoteError, result } = discovery();
    let allInstalled: boolean;
    if (phase() === "grouped") {
      if (
        sections().length > 0 ||
        continuablePreviews.length > 0 ||
        browse().error !== null ||
        remoteError
      ) {
        return null;
      }
      allInstalled = listed().length < items().length;
    } else if (
      showsResults() &&
      listed().length === 0 &&
      !result?.nextCursor &&
      !remoteError &&
      !result?.capabilityFilterIncomplete
    ) {
      allInstalled = items().length > 0;
    } else {
      return null;
    }
    const filtered = phase() === "results";
    return {
      allInstalled,
      heading: t(
        allInstalled ? "pluginsPage.allDiscoveryInstalled" : "pluginsPage.noDiscoveryResults",
      ),
      description: allInstalled
        ? t("pluginsPage.allDiscoveryInstalledHint")
        : filtered
          ? t("pluginsPage.noDiscoveryResultsHint")
          : null,
      canClearFilters: filtered && pluginDiscoveryFilterCount(discovery()) > 0,
    };
  });

  const more = createCatalogRead(
    () => discovery().reads.more,
    () => discovery().loadMoreError,
  );
  const categoriesRead = createCatalogRead(
    () => discovery().reads.categories,
    () => discovery().categoriesError,
  );

  return {
    phase,
    /** The catalog by category, also while it loads. */
    grouped,
    /** The read of this list failed. Loaded content stays beside it. */
    error: computed(() => (connected() ? browse().error : null)),
    /** Only a part of the sources answered. */
    remoteError: computed(() => {
      const { remoteError } = discovery();
      return connected() && remoteError ? formatUiExternalText(remoteError) : null;
    }),
    capabilityNotice: computed(() => {
      const { hasCurrentResult, loadMoreError, result } = discovery();
      if (!connected() || !hasCurrentResult || !result?.capabilityFilterIncomplete) {
        return null;
      }
      return result.capabilityFilterIncomplete === "unavailable"
        ? {
            kind: "unavailable" as const,
            text: t("pluginsPage.capabilityVerificationUnavailable"),
            // The continuation offers its own retry.
            canRetry: !(result.nextCursor && (result.remoteError || loadMoreError)),
          }
        : {
            kind: "unsupported" as const,
            text: t("pluginsPage.capabilityFilterUnsupported"),
            canRetry: false,
          };
    }),
    intents: computed(() => {
      const { category, intent } = discovery();
      return [
        {
          id: "all" as const,
          label: t("pluginsPage.intentAll"),
          active: (intent === "all" || intent === "official") && category === null,
        },
        ...PROMOTED.map(([id, label]) => ({ id, label: t(label), active: intent === id })),
      ];
    }),
    categories: computed(() =>
      categories().map((category) => ({
        ...category,
        active: discovery().category === category.slug,
      })),
    ),
    categoriesRead,
    sections,
    empty,
    /** One list, or official and community plugins apart when a search finds both. */
    results: computed(() => {
      if (!showsResults()) {
        return null;
      }
      const all = listed();
      const official = all.filter((plugin) => plugin.catalog.official);
      return query() && official.length > 0 && official.length < all.length
        ? {
            split: true as const,
            official,
            community: all.filter((plugin) => !plugin.catalog.official),
          }
        : { split: false as const, items: all };
    }),
    windowed: computed(() => !grouped() && listed().length > WINDOWED_FROM),
    /** Installed plugins look like the others here, so their state needs its name. */
    showsInstalledLabel(plugin: PluginDiscoveryEntry, sectionId?: string): boolean {
      if (sectionId !== undefined) {
        return sectionId === "featured" || isPinnedInCategory(plugin, sectionId);
      }
      const { capabilities, category, intent } = discovery();
      return Boolean(capabilities) || intent === "featured" || isPinnedInCategory(plugin, category);
    },
    continuation: computed(() => {
      const { hasCurrentResult, remoteError, result } = discovery();
      if (!showsResults()) {
        return null;
      }
      const { error, pending } = more();
      if (pending) {
        return { kind: "pending" as const };
      }
      if (error !== null) {
        return { kind: "failed" as const, error };
      }
      const cursor = hasCurrentResult && !remoteError ? result?.nextCursor : undefined;
      return cursor
        ? {
            kind: result?.manualContinuation ? ("manual" as const) : ("automatic" as const),
            cursor,
          }
        : null;
    }),
  };
}

export type PluginCatalogResults = ReturnType<typeof createPluginCatalogResults>;
