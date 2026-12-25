import { signal } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ListboxItem, ListboxNavigation } from "./listbox-navigation";

const item = (value: string, more: Partial<ListboxItem> = {}): ListboxItem => ({
  value,
  label: value,
  ...more,
});

function create(items: readonly ListboxItem[], selected: string | null = null) {
  const source = signal(items);
  const navigation = new ListboxNavigation(source, () => selected);
  return { source, navigation, at: () => navigation.highlighted() };
}

describe("ListboxNavigation", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("starts at the selected option, or at the first enabled one", () => {
    const items = [item("a", { disabled: true }), item("b"), item("c")];
    expect(create(items, "c").at()).toBe("c");
    expect(create(items, "a").at()).toBe("b");
    expect(create(items).at()).toBe("b");
    expect(create([]).at()).toBeNull();
  });

  it("goes round, past disabled options that do not say why", () => {
    const { navigation, at } = create([
      item("a"),
      item("b", { disabled: true }),
      item("c", { disabled: true, disabledReason: "No key" }),
      item("d"),
    ]);
    const walked = [1, 1, 1, -1, -1].map((step) => {
      navigation.move(step as 1 | -1);
      return at();
    });
    expect(walked).toEqual(["c", "d", "a", "d", "c"]);
  });

  it("goes to both ends", () => {
    const { navigation, at } = create([item("a", { disabled: true }), item("b"), item("c")], "b");
    navigation.edge("last");
    expect(at()).toBe("c");
    navigation.edge("first");
    expect(at()).toBe("b");
  });

  it("starts at the end only without a selected option", () => {
    const items = [item("a"), item("b"), item("c", { disabled: true })];
    const none = create(items);
    none.navigation.startAtEnd();
    expect(none.at()).toBe("b");
    const some = create(items, "a");
    some.navigation.startAtEnd();
    expect(some.at()).toBe("a");
  });

  it("keeps the highlight while its option is there and enabled", () => {
    const { source, navigation, at } = create([item("a"), item("b"), item("c")], "a");
    navigation.move(1);
    source.set([item("c"), item("b")]);
    expect(at()).toBe("b");
    source.set([item("c"), item("b", { disabled: true })]);
    expect(at()).toBe("c");
    source.set([]);
    expect(at()).toBeNull();
  });

  it("finds what is typed, with spaces and corrections", () => {
    const { navigation, at } = create([
      item("north"),
      item("new york"),
      item("new delhi"),
      item("École".normalize("NFD")),
    ]);
    for (const key of "new d") {
      navigation.type(key);
    }
    expect(at()).toBe("new delhi");
    expect(navigation.typing).toBe(true);
    navigation.type("Backspace");
    navigation.type("Backspace");
    navigation.type("Backspace");
    navigation.type("Backspace");
    navigation.type("o");
    expect(at()).toBe("north");
    vi.advanceTimersByTime(350);
    expect(navigation.typing).toBe(false);
    navigation.type("é");
    expect(at()).toBe("École".normalize("NFD"));
  });

  it("walks through the options of a letter that is typed again", () => {
    const { navigation, at } = create([item("beta"), item("alpha"), item("apple"), item("away")]);
    const walked = [..."aaaa"].map((key) => {
      navigation.type(key);
      return at();
    });
    expect(walked).toEqual(["alpha", "apple", "away", "alpha"]);
  });
});
