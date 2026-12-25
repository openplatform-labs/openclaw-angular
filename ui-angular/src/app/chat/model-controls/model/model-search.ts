import { computed, linkedSignal, signal, untracked, type Signal } from "@angular/core";

/** A row that the search of the picker can find. */
export interface ModelSearchRow {
  readonly key: string;
  readonly list: string;
  readonly name: string;
  readonly catalogName?: string;
  readonly keywords?: string;
  readonly providerLabel: string;
  readonly reference: string;
  readonly preference?: "favorite" | "recommended" | "snapshot";
  readonly modelId?: string;
  readonly disabled: boolean;
  readonly selected: boolean;
  /** Gets a digit. */
  readonly hasShortcut: boolean;
  readonly provider?: string;
  /** Behind "All models" of its provider. */
  readonly more?: boolean;
  /** Without a provider: whether it shows while nothing is searched. */
  readonly visible?: boolean;
}

export interface ModelSearchCatalog {
  readonly activeProvider?: string;
  readonly providers: readonly string[];
  readonly rows: readonly ModelSearchRow[];
}

const ACP_PROVIDER_TABS = new Map([
  ["acp-copilot", "github-copilot"],
  ["acp-opencode", "opencode"],
  ["acp-qwen", "qwen"],
  ["acp-vibe", "mistral"],
]);

/** The same provider reached through another protocol shares its tab. */
export const modelProviderTab = (provider: string) => ACP_PROVIDER_TABS.get(provider) ?? provider;

const PREFERENCE_RANKS = { favorite: 0, recommended: 1, ordinary: 2, snapshot: 3 } as const;
const PREFERENCE_COUNT = Object.keys(PREFERENCE_RANKS).length;
const normalize = (value: string) => value.toLocaleLowerCase().normalize("NFC");

/** Lower is better. Null does not match. */
function matchRank(row: ModelSearchRow, query: string, terms: readonly string[]): number | null {
  const reference = normalize(row.reference);
  if (row.modelId !== undefined && reference === query && reference.includes("/")) {
    return 0;
  }
  const name = normalize(row.name);
  if (
    name === query ||
    (row.catalogName && normalize(row.catalogName) === query) ||
    reference === query ||
    (row.modelId && normalize(row.modelId) === query)
  ) {
    return 1;
  }
  const keywords = normalize(row.keywords ?? "");
  const providerLabel = normalize(row.providerLabel);
  const ranked = [
    name.startsWith(query),
    name.includes(query),
    keywords.includes(query),
    providerLabel.startsWith(query),
    providerLabel.includes(query),
    reference.includes(query),
  ].indexOf(true);
  if (ranked >= 0) {
    return ranked + 2;
  }
  const text = [name, keywords, providerLabel, reference].join(" ");
  return terms.length > 1 && terms.every((term) => text.includes(term)) ? 8 : null;
}

export interface ModelSearchRowState {
  readonly rank: number;
  readonly shortcut: number | undefined;
  /** Within its list, from one. */
  readonly position: number;
  readonly size: number;
}

export interface ModelSearch {
  readonly query: Signal<string>;
  readonly filtering: Signal<boolean>;
  /** In the order of the picker. */
  readonly matches: Signal<readonly ModelSearchRow[]>;
  readonly selectable: Signal<readonly ModelSearchRow[]>;
  readonly highlighted: Signal<string | undefined>;
  /** Undefined for a row that is not shown. */
  row(key: string): ModelSearchRowState | undefined;
  /** Highlights the best match. */
  setQuery(query: string): void;
  highlight(key: string | undefined): void;
  /** Moves the highlight by one, around the ends. Returns the new row. */
  step(offset: 1 | -1): string | undefined;
  providerOpen(provider: string): boolean;
  selectProvider(provider: string): void;
  /** Back to the provider of the model in use. */
  resetProvider(): void;
  moreOpen(provider: string): boolean;
  expandMore(provider: string): void;
}

type Disclosure = {
  readonly active: string | undefined;
  readonly selected: string | undefined;
  readonly expanded: ReadonlySet<string>;
};

/**
 * Finds models, targets and accounts, and remembers which provider is shown.
 *
 * Port of createChatModelSearchView in ui/src/pages/chat/components/chat-model-picker-search-view.ts.
 */
export function createModelSearch(catalog: () => ModelSearchCatalog): ModelSearch {
  const query = signal("");
  const filtering = computed(() => Boolean(query().trim()));
  const providers = computed(
    () => ({ active: catalog().activeProvider, ids: catalog().providers }),
    {
      equal: (left, right) =>
        left.active === right.active && left.ids.join("\0") === right.ids.join("\0"),
    },
  );
  const disclosure = linkedSignal<ReturnType<typeof providers>, Disclosure>({
    source: providers,
    computation: ({ active, ids }, previous) => {
      const held = previous?.value;
      const kept =
        held && held.active === active && held.selected && ids.includes(held.selected)
          ? held.selected
          : undefined;
      return {
        active,
        selected: kept ?? active ?? ids[0],
        expanded: new Set(ids.filter((id) => held?.expanded.has(id))),
      };
    },
  });
  const providerOpen = (provider: string) => {
    const { selected } = disclosure();
    return selected !== undefined && modelProviderTab(selected) === modelProviderTab(provider);
  };
  const moreOpen = (provider: string) => disclosure().expanded.has(provider);

  const matches = computed(
    () => {
      const term = normalize(query().trim());
      const { rows } = catalog();
      if (!term) {
        return rows.filter((row) =>
          row.provider
            ? providerOpen(row.provider) && (!row.more || moreOpen(row.provider))
            : row.visible !== false,
        );
      }
      const terms = term.split(/\s+/u);
      const buckets: ModelSearchRow[][] = [];
      for (const row of rows) {
        const rank = matchRank(row, term, terms);
        if (rank !== null) {
          const preference = row.disabled ? "ordinary" : (row.preference ?? "ordinary");
          (buckets[rank * PREFERENCE_COUNT + PREFERENCE_RANKS[preference]] ??= []).push(row);
        }
      }
      return buckets.flat();
    },
    {
      equal: (left, right) =>
        left.length === right.length && left.every((row, index) => row === right[index]),
    },
  );
  const selectable = computed(() => matches().filter((row) => !row.disabled));
  const highlighted = linkedSignal<
    {
      readonly rows: readonly ModelSearchRow[];
      readonly filtering: boolean;
      readonly query: string;
    },
    string | undefined
  >({
    source: () => ({ rows: selectable(), filtering: filtering(), query: query() }),
    computation: ({ rows, filtering: searching }, previous) =>
      rows.find((row) => row.key === previous?.value)?.key ??
      (searching ? rows[0]?.key : undefined),
  });
  const states = computed(() => {
    const lists = Map.groupBy(matches(), (row) => row.list);
    const shortcuts = new Map(
      selectable()
        .slice(0, 9)
        .flatMap((row, index) => (row.hasShortcut ? [[row.key, index + 1] as const] : [])),
    );
    const result = new Map<string, ModelSearchRowState>();
    matches().forEach((row, rank) => {
      result.set(row.key, { rank, shortcut: shortcuts.get(row.key), position: 0, size: 0 });
    });
    for (const list of lists.values()) {
      list.forEach(({ key }, index) => {
        const state = result.get(key);
        if (state) {
          result.set(key, { ...state, position: index + 1, size: list.length });
        }
      });
    }
    return result;
  });

  return {
    query: query.asReadonly(),
    filtering,
    matches,
    selectable,
    highlighted: highlighted.asReadonly(),
    row: (key) => states().get(key),
    setQuery(next) {
      // The first match takes the highlight, not the row that had it before.
      highlighted.set(undefined);
      query.set(next);
    },
    highlight: (key) => highlighted.set(key),
    step: (offset) =>
      untracked(() => {
        const rows = selectable();
        const current = highlighted();
        const index = rows.findIndex((row) =>
          current === undefined ? row.selected : row.key === current,
        );
        const next =
          rows[
            index < 0
              ? offset > 0
                ? 0
                : rows.length - 1
              : (index + offset + rows.length) % rows.length
          ];
        if (next) {
          highlighted.set(next.key);
        }
        return next?.key;
      }),
    providerOpen,
    selectProvider: (selected) => disclosure.update((current) => ({ ...current, selected })),
    resetProvider: () =>
      untracked(() => {
        const { active, ids } = providers();
        disclosure.update((current) => ({ ...current, selected: active ?? ids[0] }));
      }),
    moreOpen,
    expandMore: (provider) =>
      disclosure.update((current) => ({
        ...current,
        expanded: new Set([...current.expanded, provider]),
      })),
  };
}
