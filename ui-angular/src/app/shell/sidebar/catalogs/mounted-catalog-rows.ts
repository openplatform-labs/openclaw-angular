import { DestroyRef, effect, untracked } from "@angular/core";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import type { CatalogView } from "./catalog-view-model";

type Mount = (key: string) => () => void;

/**
 * Registers the catalog rows on screen with the owner of the sidebar. It publishes a change of a
 * session that only a catalog shows, and finds a selected one, through this registration.
 */
export function mountCatalogRows(
  catalogs: () => readonly CatalogView[],
  mount: Mount,
  options?: AdapterOptions,
): void {
  const injector = adapterInjector(mountCatalogRows, options);
  const mounted = new Map<string, () => void>();
  effect(
    () => {
      const shown = new Set(shownRowKeys(catalogs()));
      untracked(() => {
        for (const [key, release] of mounted) {
          if (!shown.has(key)) {
            mounted.delete(key);
            release();
          }
        }
        for (const key of shown) {
          if (!mounted.has(key)) {
            mounted.set(key, mount(key));
          }
        }
      });
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => {
    mounted.forEach((release) => release());
    mounted.clear();
  });
}

function shownRowKeys(catalogs: readonly CatalogView[]): string[] {
  return catalogs
    .flatMap(({ hosts }) => hosts)
    .flatMap(({ groups, ungrouped }) => [...groups.map(({ page }) => page), ungrouped])
    .flatMap((page) => page?.rows.map(({ key }) => key) ?? []);
}
