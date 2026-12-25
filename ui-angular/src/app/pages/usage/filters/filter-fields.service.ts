import { computed, inject, Injectable } from "@angular/core";
import { extractQueryTerms } from "@openclaw-src/shared/usage-query.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  applySuggestionToQuery,
  buildQuerySuggestions,
  removeQueryToken,
  setQueryTokensForKey,
} from "@ui/pages/usage/query.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { UsagePageStore } from "../state/usage-page.store";
import { creatorOptions } from "./creator-options";
import {
  addQueryValues,
  includesValue,
  isErrorsTerm,
  isFieldTerm,
  type QueryField,
  QUERY_FIELDS,
  queryOptions,
  queryValues,
  toggleQueryValue,
} from "./query-fields";
import type { ValueOption } from "./value-rows";

export type FilterKey = "creator" | QueryField;
export const FILTER_KEYS: readonly FilterKey[] = ["creator", ...QUERY_FIELDS];

/** A filter with a list of values. */
export interface FilterField {
  readonly key: FilterKey;
  readonly multiple: boolean;
  readonly label: () => string;
  readonly searchLabel: () => string;
  readonly options: () => readonly ValueOption[];
  /** False while nobody knows yet which values there are. */
  readonly ready: () => boolean;
  readonly selected: () => readonly string[];
  isSelected(value: string): boolean;
  toggle(value: string): void;
  clear(): void;
  addAll?(values: readonly string[]): void;
}

const NO_OPTIONS = { agent: [], channel: [], provider: [], model: [], tool: [] };

/** The text query and the creator as separate filters. They write the same query as typing does. */
@Injectable()
export class FilterFields {
  private readonly store = inject(UsagePageStore);
  private readonly viewerId = (() => {
    const { gateway } = inject(APPLICATION_CONTEXT);
    return storeSignal(gateway, () => gateway.snapshot.selfUser?.id ?? null, { equal: Object.is });
  })();

  readonly draft = computed(() => this.store.filters().queryDraft);
  readonly terms = computed(() => extractQueryTerms(this.draft()));
  readonly suggestions = computed(() =>
    buildQuerySuggestions(this.draft(), this.terms(), this.store.filterOptions() ?? NO_OPTIONS),
  );

  readonly fields: Readonly<Record<FilterKey, FilterField>> = {
    creator: this.creatorField(),
    channel: this.queryField("channel"),
    provider: this.queryField("provider"),
    model: this.queryField("model"),
    tool: this.queryField("tool"),
  };
  readonly applied = computed(() =>
    FILTER_KEYS.filter((key) => this.fields[key].selected().length > 0),
  );

  readonly hasErrors = computed(() => this.terms().some(isErrorsTerm));
  /** What was typed and has no field. */
  readonly otherTerms = computed(() => this.terms().filter((term) => !isFieldTerm(term)));
  readonly any = computed(
    () => this.applied().length > 0 || this.hasErrors() || this.otherTerms().length > 0,
  );

  toggleErrors(): void {
    const values = queryValues(this.terms(), "has");
    this.store.changeQueryDraft(
      setQueryTokensForKey(
        this.draft(),
        "has",
        this.hasErrors()
          ? values.filter((value) => !includesValue(["errors"], value))
          : [...values, "errors"],
      ),
    );
  }

  removeTerm(raw: string): void {
    this.store.changeQueryDraft(removeQueryToken(this.draft(), raw));
  }

  applySuggestion(value: string): void {
    this.store.changeQueryDraft(applySuggestionToQuery(this.draft(), value));
  }

  clearAll(): void {
    this.store.clearQuery();
    if (this.store.filters().creatorKey !== null) {
      this.store.changeScope({ creatorKey: null });
    }
  }

  private creatorField(): FilterField {
    const selected = computed(() => this.store.filters().creatorKey);
    const choose = (creatorKey: string | null) => this.store.changeScope({ creatorKey });
    return {
      key: "creator",
      multiple: false,
      label: () => t("usage.creators.title"),
      searchLabel: () => t("usage.filters.search.creator"),
      options: computed(() =>
        creatorOptions(this.store.creatorOptions(), selected(), this.viewerId()),
      ),
      ready: () => true,
      selected: computed(() => {
        const key = selected();
        return key === null ? [] : [key];
      }),
      isSelected: (value) => value === selected(),
      toggle: (value) => choose(value === selected() ? null : value),
      clear: () => choose(null),
    };
  }

  private queryField(key: QueryField): FilterField {
    const selected = computed(() => queryValues(this.terms(), key));
    const write = (draft: string) => this.store.changeQueryDraft(draft);
    return {
      key,
      multiple: true,
      label: () => t(`usage.filters.${key}`),
      searchLabel: () => t(`usage.filters.search.${key}`),
      options: computed(() =>
        queryOptions(
          this.store.filterOptions()?.[key] ?? [],
          this.store.filterOptionsResult()?.overview?.filterOptionCounts?.[key],
          selected(),
        ),
      ),
      ready: () => this.store.filterOptions() !== undefined,
      selected,
      isSelected: (value) => includesValue(selected(), value),
      toggle: (value) => write(toggleQueryValue(this.draft(), key, selected(), value)),
      clear: () => write(setQueryTokensForKey(this.draft(), key, [])),
      addAll: (values) => write(addQueryValues(this.draft(), key, selected(), values)),
    };
  }
}

/** The name of what is selected, or how many. */
export function selectionLabel(field: FilterField): string | undefined {
  const selected = field.selected();
  return selected.length > 1 ? String(selected.length) : selectionNames(field)[0];
}

export function selectionNames(field: FilterField): string[] {
  const options = field.options();
  return field
    .selected()
    .map((value) => options.find((option) => option.value === value)?.label ?? value);
}
