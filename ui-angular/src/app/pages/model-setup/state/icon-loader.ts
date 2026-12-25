import type { ApplicationContext } from "@ui/app/context.ts";
import { hasProviderBrandIcon } from "@ui/components/provider-icon-data.ts";
import type { ModelSetupPageState } from "@ui/pages/model-setup/state.ts";
import { fetchCatalogIconBlobUrl } from "@ui/pages/plugins/icon-loader.ts";
import { PluginIconOwner, pluginIconFetchContext } from "@ui/pages/plugins/plugin-icon-owner.ts";

export type SetupIconEntry = {
  brandId?: string;
  label: string;
  icon?: string;
};

/** The bundled brand of an entry, which needs no request. */
export function resolveSetupBrandIcon(entry: SetupIconEntry): string | null {
  return entry.brandId && hasProviderBrandIcon(entry.brandId) ? entry.brandId : null;
}

/** Loads the pictures of the other providers through the gateway, which hides who asks for them. */
export function createModelSetupIconLoader(
  getContext: () => ApplicationContext,
  getPageState: () => ModelSetupPageState,
  onChange: (urls: Record<string, string>) => void,
) {
  function currentIconUrls(): Set<string> {
    const pageState = getPageState();
    if (pageState.phase !== "ready") {
      return new Set();
    }
    const { result } = pageState;
    return new Set(
      [
        ...result.candidates,
        ...result.manualProviders,
        ...(result.authOptions ?? []),
        ...(result.prepareOptions ?? []),
        ...(result.recommendedInstalls ?? []),
      ].flatMap((entry) => (entry.icon && !resolveSetupBrandIcon(entry) ? [entry.icon] : [])),
    );
  }
  const loader = new PluginIconOwner({
    getFetchContext: () => pluginIconFetchContext(getContext()),
    isConnected: (iconUrl) =>
      getContext().gateway.snapshot.phase === "connected" && currentIconUrls().has(iconUrl),
    fetchIcon: (iconUrl, context, signal) =>
      fetchCatalogIconBlobUrl({ iconUrl, ...context, signal }),
    timeoutError: () => new DOMException("catalog icon fetch timed out", "TimeoutError"),
    onUrlsChange: onChange,
  });
  return {
    reconcile(): void {
      const eligible = currentIconUrls();
      loader.reconcileKeys(eligible);
      for (const iconUrl of eligible) {
        loader.load(iconUrl);
      }
    },
    invalidate: (iconUrl: string) => loader.handleError(iconUrl),
    reset: () => loader.reset(),
  };
}
