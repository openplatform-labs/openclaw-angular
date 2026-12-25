import { ApplicationRef, inject, runInInjectionContext } from "@angular/core";

export type AppLifetime = <T>(create: () => T) => T;

/**
 * Runs a factory for an owner that outlives the page asking for it. Signal projections created
 * inside a page factory end with that page, which would silence a shared owner on the next visit.
 */
export function injectAppLifetime(): AppLifetime {
  const { injector } = inject(ApplicationRef);
  return (create) => runInInjectionContext(injector, create);
}
