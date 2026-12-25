import { signal } from "@angular/core";
import { expect, it } from "vitest";
import { createModelSearch, type ModelSearchCatalog } from "./model-search";

it("keeps canonical search ranks and matches text in any normalization", () => {
  const rows = Array.from({ length: 1_000 }, (_, index) => {
    const accent = index % 2 === 0 ? "München" : "München";
    return {
      key: index === 8 ? "account:personal" : `model-${index}`,
      list: "models",
      name: `model ${String(index).padStart(4, "0")}${index === 6 || index === 7 ? ` ${accent}` : ""}`,
      ...(index === 4 || index === 5 ? { keywords: accent } : {}),
      providerLabel: index === 2 || index === 3 ? accent : "example",
      reference: `example/${index < 2 ? accent : `model-${index}`}`,
      disabled: false,
      selected: false,
      hasShortcut: true,
    };
  });
  const catalog = signal<ModelSearchCatalog>({ providers: [], rows });
  const search = createModelSearch(catalog);
  for (const query of ["m", "mo", "mod", "mode", "model"]) {
    search.setQuery(query);
    expect(search.matches()).toHaveLength(1_000);
  }
  search.setQuery("model 0999");
  expect(search.row("model-999")).toEqual({ rank: 0, shortcut: 1, position: 1, size: 1 });
  expect(search.row("model-0")).toBeUndefined();
  const ranked = [6, 7, 4, 5, 2, 3, 0, 1].map((index) => `model-${index}`);
  for (const query of ["MÜNCHEN", "MÜNCHEN"]) {
    search.setQuery(query);
    expect(search.matches().map((row) => row.key)).toEqual(ranked);
  }
  search.setQuery("munchen");
  expect(search.matches()).toEqual([]);
  expect(search.highlighted()).toBeUndefined();
});

it("moves the highlight around the ends, from the chosen row", () => {
  const catalog = signal<ModelSearchCatalog>({
    activeProvider: "one",
    providers: ["one", "acp-qwen", "qwen"],
    rows: ["a", "b", "c"].map((key) => ({
      key,
      list: "one",
      provider: "one",
      name: key,
      providerLabel: "one",
      reference: key,
      disabled: key === "c",
      selected: key === "a",
      hasShortcut: key !== "a",
    })),
  });
  const search = createModelSearch(catalog);
  expect(search.highlighted()).toBeUndefined();
  expect(search.step(1)).toBe("b");
  expect(search.step(1)).toBe("a");
  expect(search.step(-1)).toBe("b");
  expect(search.row("b")?.shortcut).toBe(2);
  expect(search.row("a")?.shortcut).toBeUndefined();
  search.selectProvider("acp-qwen");
  expect(search.providerOpen("qwen")).toBe(true);
  expect(search.matches()).toEqual([]);
  search.resetProvider();
  expect(search.providerOpen("one")).toBe(true);
});
