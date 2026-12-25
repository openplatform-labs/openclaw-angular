import { computed, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import {
  createLinkFaviconReader,
  type LinkFaviconFetcher,
} from "@ui/pages/chat/link-favicon-cache.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

export type SourceFavicon = {
  /** An object URL, or null to show a generic icon. */
  readonly url: Signal<string | null>;
  imageFailed(url: string): void;
};

/** The favicon of a web source card. The page is never contacted directly: the fetcher proxies it. */
export function createSourceFavicon(
  sourceUrl: () => string,
  fetcher: () => LinkFaviconFetcher | undefined,
  options?: AdapterOptions,
): SourceFavicon {
  const injector = adapterInjector(createSourceFavicon, options);
  const revision = signal(0);
  const value = signal<string | null>(null);
  const failed = signal<string | null>(null);
  const reader = createLinkFaviconReader(() => revision.update((count) => count + 1));
  injector.get(DestroyRef).onDestroy(() => reader.dispose());
  effect(
    () => {
      revision();
      const url = sourceUrl();
      const fetchFavicon = fetcher();
      const hostname = URL.parse(url)?.hostname;
      untracked(() => {
        if (fetchFavicon && hostname) {
          value.set(reader.read(hostname, fetchFavicon) ?? null);
        } else {
          reader.dispose();
          value.set(null);
        }
      });
    },
    { injector },
  );
  return {
    url: computed(() => (value() === failed() ? null : value())),
    imageFailed: (url) => failed.set(url),
  };
}
