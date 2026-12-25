import { afterNextRender, inject, Injector } from "@angular/core";
import type { PluginsUninstallResult } from "@ui/../../packages/gateway-protocol/src/schema/plugins.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { pathForPluginCatalogEntry, pathForRoute } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import { pluginInstallOperations } from "@ui/pages/plugins/install-progress.ts";
import { confirmPluginRemoval } from "@ui/pages/plugins/plugin-removal-confirmation.ts";
import {
  replaceWithRemovedPlugin,
  type createPluginPageTargets,
} from "@ui/pages/plugins/plugin-removal-focus.ts";
import { pluginMutationWarnings, type createPluginsConsent } from "./plugins-consent";
import type { createPluginDetailReads } from "./plugins-detail-reads";
import type { createPluginsPageState } from "@ui/pages/plugins/plugins-page-model.ts";

type PageState = ReturnType<typeof createPluginsPageState>;

export function createPluginRemoval(options: {
  context: ApplicationContext;
  element: () => HTMLElement;
  state: PageState;
  setState: (patch: Partial<PageState>) => void;
  surface: () => "settings" | "discovery";
  activeRoutePluginId: () => string | null;
  gateway: GatewayPageBinding;
  consent: Pick<ReturnType<typeof createPluginsConsent>, "runMutation">;
  details: ReturnType<typeof createPluginDetailReads>;
  targets: Pick<
    ReturnType<typeof createPluginPageTargets>,
    "focusAfterRemoval" | "focusNextRemovalHeading"
  >;
  refreshCatalog: (client: GatewayBrowserClient) => Promise<void>;
}) {
  const {
    context,
    state,
    setState,
    gateway,
    consent,
    details,
    targets,
    refreshCatalog,
    activeRoutePluginId,
  } = options;
  const injector = inject(Injector);
  return async function uninstall(pluginId: string, rowKey: string): Promise<void> {
    const trigger = options.element().contains(document.activeElement)
      ? document.activeElement
      : null;
    const removed = state.result?.plugins.find((plugin) => plugin.id === pluginId);
    await consent.runMutation(
      rowKey,
      (client) => client.request<PluginsUninstallResult>("plugins.uninstall", { pluginId }),
      async (result, refreshError, client, isLatest) => {
        if (removed?.catalogId) {
          pluginInstallOperations(context.gateway).reconcilePluginInventory(
            "removed",
            removed.catalogId,
            pluginId,
          );
        }
        if (state.detail?.pluginId === pluginId) {
          setState({ detail: null });
        }
        if (isLatest()) {
          const notice = pluginMutationWarnings(result, refreshError);
          setState({ pageNotice: notice });
          if (options.surface() === "settings" && activeRoutePluginId() === pluginId) {
            if (removed?.clawhubPackage && removed.catalogId) {
              replaceWithRemovedPlugin(
                context,
                pathForPluginCatalogEntry(removed.catalogId, context.basePath),
                { trigger, notice },
              );
              return;
            }
            context.replace("plugin-settings", {
              pathname: pathForRoute("plugin-settings", context.basePath),
            });
          }
        }
        await refreshCatalog(client);
        const detailRead = options.surface() === "discovery" && details.catalog.receipt();
        if (detailRead) {
          await detailRead.result.catch(() => {});
        }
        if (isLatest() && (!detailRead || details.catalog.receipt() === detailRead)) {
          afterNextRender(
            () => {
              targets.focusAfterRemoval(trigger);
              // The next page may still load its code: its title gets the focus as soon as it is drawn.
              if (document.activeElement === document.body) {
                targets.focusNextRemovalHeading(trigger);
              }
            },
            { injector },
          );
        }
      },
      {
        action: "uninstall",
        confirm: () =>
          confirmPluginRemoval({
            pluginId,
            name: removed?.name ?? pluginId,
            context,
            gateway,
            inspection: details.inspection.receipt()?.result,
            detail: () => state.detail,
          }),
      },
    );
  };
}
