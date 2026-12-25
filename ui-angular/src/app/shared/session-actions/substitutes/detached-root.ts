import { Injector, runInInjectionContext, untracked } from "@angular/core";

/**
 * Substitute for ui/src/lib/reactive/detached-root.ts. What `initialize` creates belongs to its own
 * injector, so it outlives the component or computed that happens to ask for it first, and lives
 * until `dispose` is called. `renderSolidSnapshot` has no Angular version.
 */
export function createDetachedRoot<T>(initialize: (dispose: () => void) => T): T {
  const root = Injector.create({ providers: [], name: "DetachedRoot" });
  return untracked(() => runInInjectionContext(root, () => initialize(() => root.destroy())));
}
