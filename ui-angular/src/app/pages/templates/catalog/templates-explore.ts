import { computed, DestroyRef, inject, signal, type Signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import type { IconData } from "@ui/components/icon-data-types.ts";
import type { IconName } from "@ui/components/icon-data.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { GatewayConnectionScope } from "@ui/lib/gateway-connection-lifecycle.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { createPageRequestDelay } from "@ui/lib/page-request.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { templateCategories } from "@ui/lib/template-categories.ts";
import {
  readTemplatesOverview,
  searchTemplates,
  type TemplateCatalogEntry,
} from "@ui/pages/agents-home/templates-catalog-client.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { preloadTemplateArtwork } from "./template-artwork";

registerEnglishCatalog(registerTemplatesEnglish);

const SECTION_SIZE = 4;
const OVERVIEW_FRESH_MS = 30_000;
const SEARCH_DELAY_MS = 150;
const FIRST_SCREEN_SIZE = 24;
/** Shelves and cards to draw while the catalog loads. */
export const TEMPLATES_SKELETON = {
  overview: { sections: 6, cards: SECTION_SIZE },
  results: { sections: 1, cards: FIRST_SCREEN_SIZE },
} as const;

type TemplateCategory = (typeof templateCategories)[number];
type TemplateSection = {
  category: TemplateCategory;
  entries: TemplateCatalogEntry[];
  additionalEntries?: TemplateCatalogEntry[];
};
type TemplateCatalog = {
  entries: TemplateCatalogEntry[];
  featured: TemplateCatalogEntry[];
  sections: TemplateSection[];
  readAt?: number;
};

const EMPTY_CATALOG: TemplateCatalog = { entries: [], featured: [], sections: [] };

export type TemplatesExploreSelection = { readonly query: string; readonly category: string };

/** Lets the overview that led to a template come back at once. Owned by the page. */
export type TemplateOverviewHandoff = { take?: () => TemplateCatalog | undefined };

export type TemplateShelf = {
  /** "featured", a category, or "results". */
  readonly id: string;
  readonly kind: "featured" | "category" | "results";
  readonly title: string;
  readonly entries: readonly TemplateCatalogEntry[];
  /** Opens the card's template. */
  select(this: void, entry: TemplateCatalogEntry): void;
  /** Only shelves of the overview have more to show. */
  readonly viewAll?: () => void;
};

export type TemplatesExploreState =
  /** Disconnected, not permitted, or not asked yet. */
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly overview: boolean }
  | { readonly status: "error"; readonly message: string }
  | {
      readonly status: "ready";
      readonly overview: boolean;
      readonly shelves: readonly TemplateShelf[];
      /** Set when there is nothing to show. */
      readonly emptyText: string | null;
    };

export type TemplateCategoryChip = {
  readonly slug: string;
  readonly label: string;
  readonly icon: IconName | IconData;
  readonly active: boolean;
};

export type TemplatesExplore = {
  readonly query: Signal<string>;
  readonly searchDisabled: Signal<boolean>;
  readonly categories: Signal<readonly TemplateCategoryChip[]>;
  /** Connected to a gateway without the catalog, or without permission to read it. */
  readonly unavailable: Signal<boolean>;
  readonly state: Signal<TemplatesExploreState>;
  search(this: void, query: string): void;
  selectCategory(this: void, category: string): void;
  retry(this: void): void;
};

type ExploreRequest = {
  scope: GatewayConnectionScope;
  query: string;
  category: string;
  overview: boolean;
  startedAt: number;
  generation: GatewayConnectionScope["client"]["connectionGeneration"];
  identity: ReturnType<typeof gatewayPresentationScope>["key"];
  ready?: Promise<void>;
  isCurrent: () => boolean;
};
type ExploreResult =
  | { status: "loading" }
  | { status: "ready"; catalog: TemplateCatalog }
  | { status: "error"; error: unknown };

function firstScreenArtwork(catalog: TemplateCatalog): string[] {
  const entries = [
    ...catalog.featured,
    ...catalog.sections.flatMap((section) => section.entries),
    ...catalog.entries,
  ];
  const urls = new Set(entries.flatMap((entry) => (entry.iconUrl ? [entry.iconUrl] : [])));
  return [...urls].slice(0, FIRST_SCREEN_SIZE);
}

async function readOverview(current: ExploreRequest): Promise<TemplateCatalog> {
  const { client } = current.scope;
  const catalog = await readTemplatesOverview(client, SECTION_SIZE);
  if (!current.isCurrent()) {
    return EMPTY_CATALOG;
  }
  if (catalog) {
    return {
      entries: [],
      readAt: current.startedAt,
      featured: catalog.featured,
      sections: templateCategories.slice(1).flatMap((category) => {
        const section = catalog.sections.find((candidate) => candidate.category === category[0]);
        return section?.entries.length ? [{ ...section, category }] : [];
      }),
    };
  }
  // A gateway without overviews answers with a plain search result.
  const [featured, sections] = await Promise.all([
    searchTemplates(client, "", SECTION_SIZE, { featured: true }),
    Promise.all(
      templateCategories.slice(1).map(async (category) => ({
        category,
        entries: await searchTemplates(client, "", SECTION_SIZE, { category: category[0] }),
      })),
    ),
  ]);
  return {
    entries: [],
    featured,
    readAt: current.startedAt,
    sections: sections.filter((section) => section.entries.length > 0),
  };
}

async function readCatalog(current: ExploreRequest): Promise<TemplateCatalog> {
  if (current.ready) {
    await current.ready;
  }
  if (!current.isCurrent()) {
    return EMPTY_CATALOG;
  }
  if (current.overview) {
    return readOverview(current);
  }
  const entries = await searchTemplates(current.scope.client, current.query, undefined, {
    category: current.category || undefined,
  });
  return { entries, featured: [], sections: [] };
}

/** The catalog: overview by category, one category, or search results. Needs an injection context. */
export function createTemplatesExplore(options: {
  context: ApplicationContext;
  /** Kept by the page, so that it survives a visit to a template. */
  selection: () => TemplatesExploreSelection;
  onSelectionChange: (change: Partial<TemplatesExploreSelection>) => void;
  onSelect: (entry: TemplateCatalogEntry) => void;
  overviewReturn?: () => TemplateOverviewHandoff | null;
}): TemplatesExplore {
  const { context, selection } = options;
  const active = signal<{ request: ExploreRequest; result: ExploreResult } | null>(null);
  let loadedForConnection = false;
  let cancelSearch = () => {};
  const page = createGatewayPage({
    gateway: () => context.gateway,
    invalidateRequests: () => {
      cancelSearch();
      loadedForConnection = false;
      active.set(null);
    },
    onSnapshot: ({ identityChanged }) => {
      if (page.connected() && canSearch() && !loadedForConnection) {
        load(identityChanged ? "" : selection().category, identityChanged ? "" : selection().query);
      }
    },
  });
  inject(DestroyRef).onDestroy(() => cancelSearch());
  const canSearch = () =>
    canCallGatewayMethod(page.snapshot(), "templates.catalog.search", "operator.read");
  const unavailable = computed(() => page.connected() && !canSearch());

  function load(
    category = selection().category,
    query = selection().query,
    from: { delay?: number; expandedEntries?: TemplateCatalogEntry[] } = {},
  ): void {
    cancelSearch();
    const scope = page.capture();
    if (!scope || !canSearch()) {
      return;
    }
    loadedForConnection = true;
    const { ready, isCancelled, cancel } = createPageRequestDelay(from.delay ?? 0);
    cancelSearch = cancel;
    const request: ExploreRequest = {
      scope,
      query,
      category,
      overview: !query.trim() && !category,
      startedAt: Date.now(),
      generation: scope.client.connectionGeneration,
      identity: gatewayPresentationScope(context.gateway).key,
      ready,
      isCurrent: () =>
        !isCancelled() &&
        page.isCurrent(scope) &&
        canCallGatewayMethod(context.gateway.snapshot, "templates.catalog.search", "operator.read"),
    };
    const handoff = options.overviewReturn?.() ?? null;
    const previous = request.overview ? handoff?.take?.() : undefined;
    if (handoff) {
      handoff.take = undefined;
    }
    if (from.expandedEntries) {
      const catalog = { entries: from.expandedEntries, featured: [], sections: [] };
      active.set({ request, result: { status: "ready", catalog } });
      return;
    }
    active.set({ request, result: { status: "loading" } });
    void show(request, previous);
  }

  async function show(
    request: ExploreRequest,
    previous: TemplateCatalog | undefined,
  ): Promise<void> {
    const publish = (result: ExploreResult) =>
      active.update((current) => (current?.request === request ? { request, result } : current));
    const restoredArtwork = previous && firstScreenArtwork(previous);
    const restoredReady = restoredArtwork && preloadTemplateArtwork(restoredArtwork);
    let settled = false;
    if (previous && restoredReady) {
      void restoredReady.then(() => {
        if (!settled) {
          publish({ status: "ready", catalog: previous });
        }
      });
    }
    try {
      const catalog = await readCatalog(request);
      // Cards of one category were on screen before, so their artwork is not awaited.
      if (!request.category || request.query.trim()) {
        const urls = firstScreenArtwork(catalog);
        const sameArtwork =
          restoredArtwork?.length === urls.length &&
          urls.every((url, index) => url === restoredArtwork[index]);
        await (sameArtwork ? restoredReady : preloadTemplateArtwork(urls));
      }
      settled = true;
      publish({ status: "ready", catalog });
    } catch (error) {
      settled = true;
      publish({ status: "error", error });
    }
  }

  function selectCategory(category: string, expandedEntries?: TemplateCatalogEntry[]): void {
    if (category === selection().category) {
      return;
    }
    const { query } = selection();
    options.onSelectionChange({ category });
    load(category, query, { expandedEntries });
  }

  function openFromOverview(request: ExploreRequest, catalog: TemplateCatalog) {
    return (entry: TemplateCatalogEntry) => {
      const handoff = options.overviewReturn?.() ?? null;
      if (handoff && request.isCurrent()) {
        const { generation, identity } = request;
        const { client } = request.scope;
        handoff.take = () => {
          const age = Date.now() - (catalog.readAt ?? 0);
          return age >= 0 &&
            age < OVERVIEW_FRESH_MS &&
            client === context.gateway.snapshot.client &&
            generation === client.connectionGeneration &&
            identity === gatewayPresentationScope(context.gateway).key
            ? catalog
            : undefined;
        };
      }
      options.onSelect(entry);
    };
  }

  function shelves(request: ExploreRequest, catalog: TemplateCatalog): TemplateShelf[] {
    if (!request.overview) {
      const label = templateCategories.find(([slug]) => slug === request.category)?.[1];
      return catalog.entries.length === 0
        ? []
        : [
            {
              id: request.category || "results",
              kind: "results",
              title: request.category
                ? t(label ?? "templatesCatalog.categoryOther")
                : t("templatesCatalog.results"),
              entries: catalog.entries,
              select: options.onSelect,
            },
          ];
    }
    const select = openFromOverview(request, catalog);
    return [
      ...(catalog.featured.length > 0
        ? [
            {
              id: "featured",
              kind: "featured" as const,
              title: t("templatesCatalog.featured"),
              entries: catalog.featured,
              select,
            },
          ]
        : []),
      ...catalog.sections.map(({ category, entries, additionalEntries }) => ({
        id: category[0],
        kind: "category" as const,
        title: t(category[1]),
        entries,
        select,
        viewAll: () => {
          const age = Date.now() - (catalog.readAt ?? 0);
          const canExpand =
            additionalEntries && request.isCurrent() && age >= 0 && age < OVERVIEW_FRESH_MS;
          selectCategory(category[0], canExpand ? [...entries, ...additionalEntries] : undefined);
        },
      })),
    ];
  }

  return {
    query: computed(() => selection().query),
    searchDisabled: computed(() => !page.connected() || unavailable()),
    categories: computed(() =>
      templateCategories.map(([slug, label, icon]) => ({
        slug,
        label: t(label),
        icon,
        active: selection().category === slug,
      })),
    ),
    unavailable,
    state: computed<TemplatesExploreState>(() => {
      const current = active();
      if (!current) {
        return { status: "idle" };
      }
      const { request, result } = current;
      if (result.status === "loading") {
        return { status: "loading", overview: request.overview };
      }
      if (result.status === "error") {
        return {
          status: "error",
          message: formatUiError(result.error, t("templatesCatalog.unavailable")),
        };
      }
      const shown = shelves(request, result.catalog);
      return {
        status: "ready",
        overview: request.overview,
        shelves: shown,
        emptyText:
          page.connected() && !unavailable() && shown.length === 0
            ? t(
                selection().query.trim() || selection().category
                  ? "templatesCatalog.empty"
                  : "templatesCatalog.emptyUnfiltered",
              )
            : null,
      };
    }),
    search: (query) => {
      options.onSelectionChange({ query });
      load(selection().category, query, { delay: SEARCH_DELAY_MS });
    },
    selectCategory: (category) => selectCategory(category),
    retry: () => load(),
  };
}

export type TemplateCard = {
  readonly reviewLabel: string;
  /** A template without a published release can be neither opened nor added. */
  readonly openDisabled: boolean;
  readonly addLabel: string;
  readonly addText: string;
  readonly addDisabled: boolean;
  readonly adding: boolean;
};

export function templateCard(
  entry: TemplateCatalogEntry,
  catalog: { addingPackageName: string | null; canAdd: boolean },
): TemplateCard {
  const adding = catalog.addingPackageName === entry.packageName;
  return {
    reviewLabel: `${t("templatesCatalog.review")} ${entry.displayName}`,
    openDisabled: !entry.latestVersion,
    addLabel: t("templatesCatalog.addNamed", { name: entry.displayName }),
    addText: t(adding ? "templatesCatalog.adding" : "templatesCatalog.add"),
    addDisabled: !entry.latestVersion || !catalog.canAdd || catalog.addingPackageName !== null,
    adding,
  };
}
