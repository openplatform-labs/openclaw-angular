import { VisitMemory } from "./visit-memory";

afterEach(() => vi.unstubAllGlobals());

it("finds what it keeps after the router has replaced the entry", () => {
  const memory = new VisitMemory<number>();
  memory.set({ key: "list" }, 120);
  expect(memory.get({ key: "list" })).toBe(120);
  expect(memory.get({ key: "other" })).toBeUndefined();
  expect(memory.get(null)).toBeUndefined();
  memory.delete({ key: "list" });
  expect(memory.get({ key: "list" })).toBeUndefined();
});

it("forgets entries that are gone from the history", () => {
  let entries = [{ key: "a" }, { key: "b" }];
  vi.stubGlobal("navigation", { entries: () => entries });
  const memory = new VisitMemory<string>();
  memory.set({ key: "a" }, "first");
  memory.set({ key: "b" }, "second");
  entries = [{ key: "a" }, { key: "c" }];
  memory.set({ key: "c" }, "third");
  expect([memory.get({ key: "a" }), memory.get({ key: "b" }), memory.get({ key: "c" })]).toEqual([
    "first",
    undefined,
    "third",
  ]);
});
