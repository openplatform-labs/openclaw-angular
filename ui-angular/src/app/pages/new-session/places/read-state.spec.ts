import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createReadState } from "./read-state";

const settle = async () => {
  TestBed.tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

it("follows the promise that is current, and forgets the one before it", async () => {
  const current = signal<Promise<string> | undefined>(undefined);
  const state = runInInjectionContext(createPageInjector(), () => createReadState(current));
  await settle();
  expect(state()).toEqual({ kind: "idle" });

  const first = Promise.withResolvers<string>();
  current.set(first.promise);
  expect(state()).toEqual({ kind: "pending" });
  await settle();
  const second = Promise.withResolvers<string>();
  current.set(second.promise);
  await settle();
  first.resolve("old");
  await settle();
  expect(state()).toEqual({ kind: "pending" });
  second.resolve("new");
  await settle();
  expect(state()).toEqual({ kind: "done", value: "new" });

  current.set(undefined);
  expect(state()).toEqual({ kind: "idle" });
});

it("keeps the reason of a read that failed, until it is read again", async () => {
  const failure = new Error("Unavailable");
  const failed = Promise.reject(failure);
  const current = signal<Promise<string>>(failed);
  const state = runInInjectionContext(createPageInjector(), () => createReadState(current));
  await settle();
  expect(state()).toEqual({ kind: "failed", error: failure });
  current.set(Promise.resolve("back"));
  expect(state()).toEqual({ kind: "pending" });
  await settle();
  expect(state()).toEqual({ kind: "done", value: "back" });
});
