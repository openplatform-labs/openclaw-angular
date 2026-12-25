import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import type { extractQueryTerms } from "@openclaw-src/shared/usage-query.ts";
import { setQueryTokensForKey } from "@ui/pages/usage/query.ts";
import type { ValueOption } from "./value-rows";

export type QueryTerms = ReturnType<typeof extractQueryTerms>;
/** The parts of the text query that have a list to choose from. */
export type QueryField = "channel" | "provider" | "model" | "tool";
export const QUERY_FIELDS: readonly QueryField[] = ["channel", "provider", "model", "tool"];

const same = (a: string | undefined, b: string | undefined) =>
  normalizeLowercaseStringOrEmpty(a ?? "") === normalizeLowercaseStringOrEmpty(b ?? "");

export const includesValue = (values: readonly string[], value: string) =>
  values.some((entry) => same(entry, value));

export function queryValues(terms: QueryTerms, key: string): string[] {
  return terms
    .filter((term) => same(term.key, key))
    .map((term) => term.value)
    .filter(Boolean);
}

/** The known values, and those of the query that nothing in the range has. */
export function queryOptions(
  known: readonly string[],
  counts: Readonly<Record<string, number>> | undefined,
  selected: readonly string[],
): ValueOption[] {
  const missing = selected.filter((value) => !includesValue(known, value));
  return [
    ...known.map((value) => ({
      value,
      label: value,
      count: counts && Object.hasOwn(counts, value) ? counts[value] : undefined,
    })),
    ...missing.map((value) => ({ value, label: value })),
  ];
}

export function toggleQueryValue(
  draft: string,
  key: string,
  selected: readonly string[],
  value: string,
): string {
  return setQueryTokensForKey(
    draft,
    key,
    includesValue(selected, value)
      ? selected.filter((entry) => !same(entry, value))
      : [...selected, value],
  );
}

export function addQueryValues(
  draft: string,
  key: string,
  selected: readonly string[],
  values: readonly string[],
): string {
  const added = values.filter((value) => !includesValue(selected, value));
  return setQueryTokensForKey(draft, key, [...selected, ...added]);
}

export const isErrorsTerm = (term: QueryTerms[number]) =>
  same(term.key, "has") && same(term.value, "errors");

/** Has its own row or chip, so that it is not listed as text as well. */
export const isFieldTerm = (term: QueryTerms[number]) =>
  isErrorsTerm(term) || QUERY_FIELDS.some((key) => same(term.key, key));
