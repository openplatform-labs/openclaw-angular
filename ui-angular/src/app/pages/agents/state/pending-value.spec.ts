import { signal } from "@angular/core";
import { expect, it } from "vitest";
import { createCompletion } from "./completion";
import { createPendingValue } from "./pending-value";

it("shows the newest open value and falls back to the owner's value", () => {
  const settled = signal("a");
  const shown = createPendingValue(settled);
  const endFirst = shown.show("b");
  const endSecond = shown.show("c");
  expect(shown.value()).toBe("c");
  endSecond();
  expect(shown.value()).toBe("b");
  settled.set("d");
  endFirst();
  expect(shown.value()).toBe("d");
});

it("follows only the newest tracked promise", async () => {
  const completion = createCompletion();
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  completion.track(first.promise);
  completion.track(second.promise);
  first.reject(new Error("old"));
  await first.promise.catch(() => {});
  await Promise.resolve();
  expect(completion.state()).toEqual({ pending: true, error: null });
  const failure = new Error("new");
  second.reject(failure);
  await second.promise.catch(() => {});
  await Promise.resolve();
  expect(completion.state()).toEqual({ pending: false, error: failure });
  completion.track(null);
  expect(completion.state()).toEqual({ pending: false, error: null });
});
