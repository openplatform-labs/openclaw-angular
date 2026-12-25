import { linkedSignal, untracked } from "@angular/core";

export type ListboxItem = {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
};

const TYPEAHEAD_RESET_MS = 350;
const normalize = (text: string) => text.toLocaleLowerCase().normalize("NFC");

/** The keys stop at a disabled option only when it says why it is disabled. */
const isReachable = (item: ListboxItem) => !item.disabled || Boolean(item.disabledReason);

/**
 * The highlight of a listbox whose focus stays on the list or on its search field, moved by the arrow
 * keys and by typing ahead. The list of ui/src gets this from @zag-js/menu, which ui-angular does not
 * have.
 */
export class ListboxNavigation {
  /**
   * The option that Enter chooses. After a change of the items it stays while it is enabled, then it
   * goes to the selected option, then to the first enabled one.
   */
  readonly highlighted = linkedSignal<readonly ListboxItem[], string | null>({
    source: () => this.items(),
    computation: (items, previous) => {
      const value = previous?.value ?? null;
      return value !== null && isEnabled(items, value) ? value : this.initial(items);
    },
  });
  private typed = "";
  private typedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    /** In the order of the rows. */
    readonly items: () => readonly ListboxItem[],
    private readonly selected: () => string | null = () => null,
  ) {}

  /** A space is then part of the text, and does not choose anything. */
  get typing(): boolean {
    return this.typed !== "";
  }

  move(step: 1 | -1): void {
    const items = this.items();
    const { length } = items;
    const from = items.findIndex(({ value }) => value === this.highlighted());
    let index = from < 0 ? (step === 1 ? -1 : length) : from;
    for (let left = length; left > 0; left -= 1) {
      index = (index + step + length) % length;
      const item = items[index];
      if (item && isReachable(item)) {
        this.highlighted.set(item.value);
        return;
      }
    }
  }

  edge(edge: "first" | "last"): void {
    const items = this.items();
    const item = edge === "first" ? items.find(isReachable) : items.findLast(isReachable);
    if (item) {
      this.highlighted.set(item.value);
    }
  }

  /** What the list starts with when ArrowUp opened it: the selected option or the last one. */
  startAtEnd(): void {
    const items = this.items();
    const selected = this.selected();
    if (selected === null || !isEnabled(items, selected)) {
      this.highlighted.set(items.findLast((item) => !item.disabled)?.value ?? null);
    }
  }

  /** Back to the selected option, or to the first enabled one. */
  reset(): void {
    this.stopTyping();
    this.highlighted.set(this.initial(this.items()));
  }

  /** Takes a character or "Backspace". The same letter again and again walks through its options. */
  type(key: string): void {
    const typed = key === "Backspace" ? this.typed.slice(0, -1) : this.typed + key;
    this.stopTyping();
    this.typed = typed;
    this.typedTimer = setTimeout(() => (this.typed = ""), TYPEAHEAD_RESET_MS);
    const [first] = typed;
    if (!first) {
      return;
    }
    const query = normalize([...typed].every((char) => char === first) ? first : typed);
    const items = this.items();
    const current = items.findIndex(({ value }) => value === this.highlighted());
    const start = Math.max(0, query.length > 1 ? current : current + 1);
    const match = [...items.slice(start), ...items.slice(0, start)].find(
      (item) => normalize(item.label.trim()).startsWith(query) && isReachable(item),
    );
    if (match) {
      this.highlighted.set(match.value);
    }
  }

  stopTyping(): void {
    clearTimeout(this.typedTimer);
    this.typed = "";
  }

  private initial(items: readonly ListboxItem[]): string | null {
    const selected = untracked(this.selected);
    return selected !== null && isEnabled(items, selected)
      ? selected
      : (items.find((item) => !item.disabled)?.value ?? null);
  }
}

function isEnabled(items: readonly ListboxItem[], value: string): boolean {
  const item = items.find((candidate) => candidate.value === value);
  return item !== undefined && !item.disabled;
}
