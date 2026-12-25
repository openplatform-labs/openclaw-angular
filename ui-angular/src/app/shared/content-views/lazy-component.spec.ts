import { Component } from "@angular/core";
import { expect, it, vi } from "vitest";
import { lazyComponent } from "./lazy-component";

@Component({ template: "" })
class Loaded {}

it("loads once, reports a failure and can try again", async () => {
  const load = vi
    .fn<() => Promise<typeof Loaded>>()
    .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module: /a.js"))
    .mockResolvedValue(Loaded);
  const lazy = lazyComponent(load);
  expect(load).not.toHaveBeenCalled();
  lazy.load();
  lazy.load();
  expect(load).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(lazy.failure()?.stale).toBe(true));
  expect(lazy.component()).toBeUndefined();

  lazy.load();
  expect(lazy.failure()).toBeUndefined();
  await vi.waitFor(() => expect(lazy.component()).toBe(Loaded));
  lazy.load();
  expect(load).toHaveBeenCalledTimes(2);
});
