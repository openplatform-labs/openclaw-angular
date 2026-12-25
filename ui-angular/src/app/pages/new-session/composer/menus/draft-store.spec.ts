import { computed } from "@angular/core";
import { expect, it } from "vitest";
import { createDraftStore } from "./draft-store";

it("reports a change and stays quiet when a callback leaves everything as it was", () => {
  const [state, setState] = createDraftStore({ open: false, index: 0 });
  let reads = 0;
  const index = computed(() => {
    reads += 1;
    return state.index;
  });
  expect(index()).toBe(0);
  setState((draft) => {
    draft.index = 1;
    draft.index = 0;
  });
  expect(index()).toBe(0);
  expect(reads).toBe(1);
  setState((draft) => {
    draft.index = 3;
  });
  expect(index()).toBe(3);
  expect(reads).toBe(2);
});

it("replaces a list that was changed in place, so that its readers notice", () => {
  const [state, setState] = createDraftStore<{ items: string[] }>({ items: ["a"] });
  const items = computed(() => state.items);
  const before = items();
  setState((draft) => {
    draft.items.push("b");
  });
  expect(items()).toEqual(["a", "b"]);
  expect(items()).not.toBe(before);
});

it("shows a change to the code that makes it, and to a nested change", () => {
  const [state, setState] = createDraftStore({ index: 0, seen: 0 });
  setState((draft) => {
    draft.index = 1;
    expect(draft.index).toBe(1);
    setState((nested) => {
      nested.seen = nested.index;
    });
  });
  expect(state).toMatchObject({ index: 1, seen: 1 });
});
