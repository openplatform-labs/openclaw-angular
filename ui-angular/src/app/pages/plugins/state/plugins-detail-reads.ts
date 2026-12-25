import { signal, type Signal } from "@angular/core";
import { createCompletion, type CompletionState } from "../../agents/state/completion";
import type { ToolsCatalogResult } from "@ui/api/types.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import type { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import { inspectPlugin } from "@ui/lib/plugins/capability-consent-error.ts";
import { loadPluginDiscoveryDetail, type PluginDiscoveryEntry } from "@ui/lib/plugins/index.ts";
import { pluginRowKey } from "./plugin-row-message";
import type {
  createPluginsPageState,
  PluginsPageCatalogDetail,
  PluginsPageDetail,
} from "@ui/pages/plugins/plugins-page-model.ts";
import type { PluginsRouteData } from "@ui/pages/plugins/route-data.ts";
import type { PluginToolPreview } from "./plugin-preview";

type ReadReceipt = { result: Promise<unknown> };
export type PluginDetailRead = {
  receipt: Signal<ReadReceipt | null>;
  state: Signal<CompletionState>;
};

function createReadReceipt() {
  const receipt = signal<ReadReceipt | null>(null);
  const completed = createCompletion();
  let retire = () => {};
  const reset = () => {
    retire();
    receipt.set(null);
    completed.track(null);
  };
  return {
    receipt: receipt.asReadonly(),
    state: completed.state,
    reset,
    release: () => retire(),
    observe: (result: Promise<unknown>) => {
      reset();
      const lifetime = Promise.withResolvers<void>();
      retire = lifetime.resolve;
      const completion = Promise.race([result, lifetime.promise]);
      void completion.catch(() => {});
      receipt.set({ result: completion });
      completed.track(completion);
    },
  };
}

export function createPluginDetailReads(options: {
  state: ReturnType<typeof createPluginsPageState>;
  setState: (patch: Partial<ReturnType<typeof createPluginsPageState>>) => void;
  gateway: () => GatewayPageBinding;
  context: ApplicationContext;
  surface: () => "discovery" | "settings";
  routeData: () => PluginsRouteData | undefined;
  uninstalling: () => boolean;
  selectInstalled: (pluginId: string | null) => void;
  findCatalogEntry: (id: string) => PluginDiscoveryEntry | undefined;
}) {
  const inspection = createReadReceipt();
  const catalog = createReadReceipt();
  const { state, setState } = options;
  async function showDetails(pluginId: string | null, loadInspection = true): Promise<void> {
    inspection.reset();
    options.selectInstalled(pluginId);
    const plugin = state.result?.plugins.find((entry) => entry.id === pluginId);
    const cachedCatalog = state.catalogDetail?.result;
    const gateway = options.gateway();
    const canInspect = !pluginId || state.busy[pluginRowKey(pluginId)] !== "uninstall";
    const current = state.detail;
    const previous = current?.pluginId === pluginId ? current : null;
    const initial = pluginId
      ? {
          ...previous,
          pluginId,
          inspection: previous?.inspection ?? null,
          catalog:
            previous?.catalog ??
            (cachedCatalog && cachedCatalog.plugin.id === plugin?.catalogId
              ? cachedCatalog
              : undefined),
        }
      : null;
    setState({ detail: initial });
    const scope = gateway.capture();
    if (!loadInspection || !plugin?.installed || !initial || !scope || !canInspect) {
      return;
    }
    const { client } = scope;
    let ownedDetail: PluginsPageDetail = initial;
    const isCurrent = () => gateway.isCurrent(scope) && state.detail === ownedDetail;
    const publish = (patch: Partial<PluginsPageDetail>) => {
      if (!isCurrent()) {
        return;
      }
      ownedDetail = { ...ownedDetail, ...patch };
      setState({ detail: ownedDetail });
    };
    const tools =
      isGatewayMethodAdvertised({ hello: gateway.snapshot?.hello }, "tools.catalog") === true
        ? client
            .request<ToolsCatalogResult>("tools.catalog", { includePlugins: true })
            .catch(() => undefined)
        : Promise.resolve(undefined);
    try {
      const read = inspectPlugin(client, plugin.id);
      inspection.observe(read);
      const inspected = await read;
      if (!isCurrent()) {
        return;
      }
      publish({
        inspection: inspected,
        tools: undefined,
        catalog: inspected.catalog ?? initial.catalog,
        catalogLoading: Boolean(plugin.catalogId && !inspected.catalog && !initial.catalog),
      });
      void tools.then((toolCatalog) => {
        if (!toolCatalog) {
          return;
        }
        const toolDetails = new Map<string, PluginToolPreview>(
          inspected.declared.tools.map((id) => [id, { id, label: id }]),
        );
        for (const group of toolCatalog.groups.filter((entry) => entry.pluginId === plugin.id)) {
          for (const tool of group.tools) {
            toolDetails.set(tool.id, {
              id: tool.id,
              label: tool.label,
              description: tool.fullDescription ?? tool.description,
              parameters: tool.parameters,
            });
          }
        }
        publish({ tools: [...toolDetails.values()] });
      });
      if (!plugin.catalogId) {
        return;
      }
      try {
        const catalogDetail = await loadPluginDiscoveryDetail(
          client,
          plugin.catalogId,
          undefined,
          plugin.version,
        );
        publish({ catalog: catalogDetail, catalogLoading: false });
      } catch {
        publish({ catalogLoading: false });
      }
    } catch {}
  }
  async function showCatalogDetail(id: string | null): Promise<void> {
    catalog.reset();
    if (options.surface() !== "discovery") {
      setState({ catalogDetail: null });
      return;
    }
    const gateway = options.gateway();
    const context = options.context;
    const location = options.routeData()?.location;
    const inventory = state.result;
    const uninstalling = options.uninstalling();
    const current = state.catalogDetail;
    if (uninstalling && current?.id === id) {
      return;
    }
    const previous = current?.id === id ? current : null;
    const previousResult = previous?.result;
    if (
      previousResult?.detail.origin === "local" &&
      previousResult.plugin.local.installed &&
      inventory &&
      !inventory.plugins.some((plugin) => plugin.id === previousResult.plugin.local.pluginId)
    ) {
      setState({ catalogDetail: null });
      void showDetails(null);
      context.replace("plugins", { pathname: pathForRoute("plugins", context.basePath) });
      return;
    }
    const scope = gateway.capture();
    const entry = id && scope && !previous?.preview ? options.findCatalogEntry(id) : undefined;
    const preview = previous?.preview ?? (entry && { id: entry.id, catalog: entry.catalog });
    const detail: PluginsPageCatalogDetail | null = id
      ? { id, preview, result: previousResult ?? null }
      : null;
    if (current?.id !== id) {
      void showDetails(null);
    }
    setState({ catalogDetail: detail });
    if (!detail || !scope) {
      return;
    }
    const installed = inventory?.plugins.find(
      (plugin) => plugin.installed && plugin.catalogId === id,
    );
    const clearInstallLink = () => {
      if (new URLSearchParams(location?.search).get("action") === "install") {
        context.replace("plugins", { pathname: location?.pathname, search: "" });
      }
    };
    if (installed) {
      clearInstallLink();
      await showDetails(installed.id);
      return;
    }
    void showDetails(null);
    const isCurrent = () => gateway.isCurrent(scope) && state.catalogDetail === detail;
    try {
      const read = loadPluginDiscoveryDetail(scope.client, detail.id);
      catalog.observe(read);
      const result = await read;
      if (isCurrent()) {
        const local = result.plugin.local;
        const currentInstalled = state.result?.plugins.find(
          (plugin) => plugin.installed && plugin.catalogId === detail.id,
        );
        if (local.installed && state.result && !currentInstalled) {
          setState({ catalogDetail: null });
          void showDetails(null);
          context.replace("plugins", { pathname: pathForRoute("plugins", context.basePath) });
          return;
        }
        setState({ catalogDetail: { ...detail, result } });
        void showDetails(local.installed ? (currentInstalled?.id ?? local.pluginId ?? null) : null);
        clearInstallLink();
      }
    } catch (error) {
      if (isCurrent()) {
        setState({ catalogDetail: { ...detail, error: formatUiError(error) } });
      }
    }
  }
  return { inspection, catalog, showDetails, showCatalogDetail };
}
