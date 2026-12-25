import { DestroyRef, inject } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";

export function createCredentialPresentation(router: ApplicationContext["router"]) {
  let lifetime = Promise.withResolvers<void>();
  function retire() {
    lifetime.resolve();
    lifetime = Promise.withResolvers<void>();
  }
  let route = router.getState().location;
  const stop = router.subscribe(({ location }) => {
    if (
      route.pathname !== location.pathname ||
      route.search !== location.search ||
      route.hash !== location.hash
    ) {
      route = location;
      retire();
    }
  });
  inject(DestroyRef).onDestroy(() => {
    stop();
    retire();
  });
  return {
    get lifetime() {
      return lifetime.promise;
    },
    retire,
  };
}
