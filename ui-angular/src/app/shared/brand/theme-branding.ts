import { inject, InjectionToken, resource, type Resource, type Signal } from "@angular/core";
import type { ThemeBranding } from "@openclaw/gateway-protocol/theme";
import { currentThemeBranding, subscribeThemeBranding } from "@ui/app/theme-branding.ts";
import { storeSignal } from "../../core/state/store-signal";

/** The branding of the current theme. Call it in an injection context. */
export function themeBranding(): Signal<ThemeBranding> {
  return storeSignal({ subscribe: subscribeThemeBranding }, currentThemeBranding, {
    equal: Object.is,
  });
}

/** Fetches the artwork of a theme plugin with the user's access and turns it into a blob URL. */
export const THEME_ARTWORK_LOADER = new InjectionToken<(url: string) => Promise<string | null>>(
  "THEME_ARTWORK_LOADER",
  {
    providedIn: "root",
    factory: () => async (url) => {
      const { fetchPluginThemeArtworkBlobUrl } = await import("@ui/pages/plugins/icon-loader.ts");
      return fetchPluginThemeArtworkBlobUrl({ url });
    },
  },
);

/**
 * An address for `<img>` with the artwork that a theme plugin serves at a URL. It has no value
 * while the artwork loads, and null when that fails. Call it in an injection context.
 */
export function pluginThemeArtwork(
  url: () => string | undefined,
): Resource<string | null | undefined> {
  const load = inject(THEME_ARTWORK_LOADER);
  return resource({ params: url, loader: ({ params }) => load(params).catch(() => null) });
}
