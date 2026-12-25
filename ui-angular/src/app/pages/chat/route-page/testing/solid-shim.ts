import { DestroyRef, inject, runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";

/**
 * Test support only. What the test supports of ui/src/pages/chat import from solid-js, with the
 * Angular meaning: a root is an injector, and a flush runs effects and render hooks.
 */
export const flush = (): void => TestBed.tick();

export function createRoot<T>(create: (dispose: () => void) => T): T {
  const injector = createPageInjector();
  return runInInjectionContext(injector, () => create(() => injector.destroy()));
}

export const onCleanup = (cleanup: () => void): void => {
  inject(DestroyRef).onDestroy(cleanup);
};

/** Called while modules load, by helpers of tests that source-tests.config.mjs leaves out. */
export const createContext = (): object => ({});
