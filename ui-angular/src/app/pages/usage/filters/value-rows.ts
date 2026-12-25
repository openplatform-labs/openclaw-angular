import type { SessionUsageCreator } from "@openclaw-src/shared/usage-types.ts";

export type ValueOption = {
  readonly value: string;
  readonly label: string;
  readonly secondary?: string;
  readonly count?: number;
  /** Always above the others. */
  readonly pinned?: boolean;
  /** Shown with its picture. */
  readonly owner?: SessionUsageCreator["actor"];
};

export type ValueRows = {
  readonly pinned: readonly ValueOption[];
  readonly rest: readonly ValueOption[];
};

const normalize = (value: string) => value.toLocaleLowerCase().normalize("NFC");

const byCount = (a: ValueOption, b: ValueOption) =>
  (b.count ?? 0) - (a.count ?? 0) || a.label.localeCompare(b.label);

/**
 * The options that match every word of the query. `keepOnTop` are the values that were selected when
 * the list opened: they stay above the others, so that a click does not move a row away.
 */
export function valueRows(
  options: readonly ValueOption[],
  query: string,
  keepOnTop: ReadonlySet<string>,
): ValueRows {
  const terms = normalize(query.trim()).split(/\s+/u).filter(Boolean);
  const matches = options.filter((option) => {
    const text = normalize([option.label, option.value, option.secondary ?? ""].join(" "));
    return terms.every((term) => text.includes(term));
  });
  const onTop = (option: ValueOption) => option.pinned === true || keepOnTop.has(option.value);
  return {
    pinned: matches
      .filter(onTop)
      .toSorted((a, b) => Number(b.pinned === true) - Number(a.pinned === true) || byCount(a, b)),
    rest: matches.filter((option) => !onTop(option)).toSorted(byCount),
  };
}
