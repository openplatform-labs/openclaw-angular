import { computed, effect, untracked } from "@angular/core";
import { normalizeToolPolicyName } from "@openclaw-src/agents/tool-policy-shared.ts";
import {
  pathForPluginCatalogEntry,
  pathForPluginSettings,
  pathForRoute,
} from "@ui/app-route-paths.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { configSecretFields } from "@ui/lib/config/config-secret-fields.ts";
import { resolveEditableSnapshotConfig } from "@ui/lib/config/config-state-model.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import type { PluginDiscoveryEntry } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  pluginDetailLocation,
  type InstalledPluginDetailTab,
} from "@ui/pages/plugins/detail-tabs.ts";
import {
  clearPluginDiscoveryFilters,
  selectPluginDiscoveryShelf,
} from "@ui/pages/plugins/discovery-selection.ts";
import { pluginToolBlockEntries } from "@ui/pages/plugins/settings-model.ts";
import type { PluginCatalogCardInput } from "./catalog-card";
import { createPluginCatalogFilters } from "./catalog-filters";
import { createPluginCatalogResults } from "./catalog-results";
import { createConfigFailure } from "./config-failure";
import { createInstalledPlugins, describePluginTools } from "./installed-plugins";
import { pluginRowKey } from "./plugin-row-message";
import type { PluginsPageModel } from "./plugins-page-state";
import { createAdvancedPluginSettings, createPluginSettingsEditor } from "./settings-editor";
import type { PluginSettingsTab } from "./settings-types";

registerEnglishCatalog(registerPluginManagementEnglish);

/** Connects the page state to its lists, forms and addresses. Call it in an injection context. */
export function createPluginsView(page: PluginsPageModel) {
  const { context } = page;
  const runtime = context.runtimeConfig;
  const notEqual = { equal: () => false };
  const state = computed(() => page.read(), notEqual);
  const canCall = (method: string) => {
    state();
    return canCallGatewayMethod(page.gateway.snapshot, method, "operator.admin");
  };
  /** An update replaces the files that an installation writes. */
  const installPaused = computed(() => {
    state();
    const { updateReconciliationPending, updateRunning } = context.overlays.snapshot;
    return updateRunning || updateReconciliationPending;
  });
  const installTitle = computed(() =>
    installPaused() ? t("pluginsPage.installPausedByUpdate") : undefined,
  );
  const shared = computed(() => {
    const { busy, messages, result } = state();
    return {
      connected: page.gateway.connected,
      busy,
      messages,
      installProgress: page.consent.read().installProgress,
      ...(result ? { inventory: result.plugins } : {}),
    };
  }, notEqual);

  const results = createPluginCatalogResults(() => ({
    ...shared(),
    discovery: page.discovery.read(),
  }));
  const cardInput = (plugin: PluginDiscoveryEntry): PluginCatalogCardInput => ({
    ...shared(),
    plugin,
    client: page.gateway.client,
    canInstall: page.canMutate() && !installPaused(),
    signInBusy: page.mcpLogin.busy,
    onInstall: (id, disclosed) => void page.installCatalogEntry(id, disclosed),
    onRetryInstall: (id) => void page.consent.retryInstall(`install:${id}`),
    onContinueInstall: (id, request) => void page.consent.install(request, `install:${id}`),
    ...(canCall("mcp.authLogin")
      ? {
          onSignIn: (pluginId: string, serverName: string) =>
            void page.mcpLogin.start(serverName, pluginId),
        }
      : {}),
  });

  const detail = computed(() => state().detail, notEqual);
  const inspection = computed(() => detail()?.inspection ?? null, notEqual);
  const tools = computed(
    () =>
      detail()?.tools ??
      (inspection()?.declared.tools ?? detail()?.catalog?.detail.contracts?.tools ?? []).map(
        (id) => ({ id, label: id }),
      ),
    notEqual,
  );
  const manageToolBlocks = () => {
    const { detail: current, installedDetailTab } = page.read();
    return (
      page.surface === "settings" &&
      installedDetailTab !== "configuration" &&
      runtime.canPatch === true &&
      page.accessBlockedReason() === null &&
      Boolean(current?.inspection) &&
      Boolean((current?.tools ?? current?.inspection?.declared.tools)?.length)
    );
  };
  const managesToolBlocks = computed(manageToolBlocks);
  effect(() => {
    if (managesToolBlocks()) {
      untracked(() => void runtime.ensureLoaded());
    }
  });
  const toolBlocks = computed(() => {
    state();
    return managesToolBlocks()
      ? pluginToolBlockEntries(resolveEditableSnapshotConfig(runtime.state.configSnapshot))
      : undefined;
  });
  const canChangeTools = computed(() => {
    state();
    return Boolean(toolBlocks()) && !runtime.state.configLoading && !runtime.state.lastError;
  });
  const toolRows = computed(() => {
    const current = detail();
    return current
      ? describePluginTools({
          pluginId: current.pluginId,
          plugins: state().result?.plugins ?? [],
          tools: tools(),
          blocks: toolBlocks(),
        })
      : [];
  });

  const settings = createPluginSettingsEditor(() => {
    const { detail: current } = state();
    return {
      pluginId: current?.pluginId ?? "",
      connected: page.gateway.connected,
      // The state changes in place; the copy makes a new value of it.
      config: { ...runtime.state },
      canEdit: page.canEditConfig(),
      secretFields: configSecretFields(context),
      inspection: inspection(),
      inspectionPending: page.inspectionRead.state().pending,
      onPatch: (path, value) => page.settings.patch(path, value),
    };
  });

  const advanced = createAdvancedPluginSettings(() => {
    state();
    return {
      connected: page.gateway.connected,
      config: { ...runtime.state },
      canEdit: page.canEditConfig(),
      secretFields: configSecretFields(context),
      onPatch: (path, value) => page.settings.patch(path, value),
    };
  });
  const settingsFailure = createConfigFailure(() => {
    state();
    return {
      state: runtime.state,
      schemaRead: runtime.schemaRead,
      hasSettings: settings.params() !== null,
    };
  });
  const advancedFailure = createConfigFailure(() => {
    state();
    return {
      state: runtime.state,
      schemaRead: runtime.schemaRead,
      hasSettings: advanced() !== null,
    };
  });

  const settingsParent = () =>
    new URLSearchParams(page.routeData?.location.search ?? "").get("from") === "plugins"
      ? ("plugins" as const)
      : ("plugin-settings" as const);

  function selectDetailTab(tab: InstalledPluginDetailTab): void {
    const pluginId = page.state.detail?.pluginId;
    if (tab === "configuration" && page.surface === "discovery" && pluginId) {
      context.navigate("plugin-settings", {
        pathname: pathForPluginSettings(pluginId, context.basePath),
        search: "?view=settings&from=plugins",
      });
      return;
    }
    page.setState({ installedDetailTab: tab });
    context.navigate(
      page.surface === "discovery" ? "plugins" : "plugin-settings",
      pluginDetailLocation(page.routeData?.location, tab === "configuration"),
    );
  }

  return {
    installPaused,
    installTitle,
    results,
    filters: createPluginCatalogFilters({
      selection: () => {
        state();
        return page.discovery.read();
      },
      update: (change) => page.selectDiscovery(change),
    }),
    /** Input for `createPluginCatalogCard`. */
    cardInput,
    installed: createInstalledPlugins(() => state().result?.plugins),
    settings,
    /** The page itself shows a failed write, so only failed reads appear in the form. */
    settingsError: computed(() => {
      const failure = settingsFailure();
      return failure?.cause === "read" ? failure.text : null;
    }),
    advanced,
    advancedError: advancedFailure,
    /** The settings can hold secrets, so only an administrator may see them. */
    canReadSettings: computed(() => {
      state();
      return hasOperatorAdminAccess(page.gateway.snapshot?.hello?.auth ?? null);
    }),
    tools: {
      rows: toolRows,
      canChange: canChangeTools,
      saving: computed(() => {
        state();
        return runtime.state.configAutoSaveStatus === "saving";
      }),
      /** Blocks or allows one tool for all agents, on top of the newest configuration. */
      async allow(toolId: string, allowed: boolean): Promise<boolean> {
        const name = normalizeToolPolicyName(toolId);
        const row = toolRows().find(({ tool }) => normalizeToolPolicyName(tool.id) === name);
        if (!canChangeTools() || !row?.access || row.access.blockedByRule) {
          return false;
        }
        return runtime.patchFromSnapshot((snapshot) => {
          const entries = pluginToolBlockEntries(snapshot);
          if (!entries) {
            return { error: t("pluginsPage.toolBlockUnavailable") };
          }
          const remaining = entries.filter((entry) => normalizeToolPolicyName(entry) !== name);
          return {
            options: {
              raw: { tools: { deny: allowed ? remaining : [...remaining, name] } },
              note: `tools: ${allowed ? "unblock" : "block"} ${name}`,
              ...(allowed ? { replacePaths: ["tools.deny"] } : {}),
              canDispatch: () => untracked(manageToolBlocks),
            },
          };
        });
      },
    },
    accounts: computed(() =>
      (inspection()?.mcpAuth ?? []).map(({ serverName, state: account }) => {
        const connected = account === "authorized";
        return {
          serverName,
          connected,
          disabled: page.mcpLogin.busy || !canCall(connected ? "mcp.authLogout" : "mcp.authLogin"),
        };
      }),
    ),
    toggleAccount(serverName: string): void {
      const account = inspection()?.mcpAuth?.find((entry) => entry.serverName === serverName);
      if (!account || page.mcpLogin.busy) {
        return;
      }
      if (account.state !== "authorized") {
        if (canCall("mcp.authLogin")) {
          void page.mcpLogin.start(serverName);
        }
      } else if (canCall("mcp.authLogout")) {
        void page.mcpLogin.signOut(serverName);
      }
    },
    /** Opens the sign-in of the model provider that the plugin adds. */
    connectProvider: computed(() => {
      const current = detail();
      const inspected = inspection();
      const plugin = state().result?.plugins.find((entry) => entry.id === current?.pluginId);
      if (
        !current ||
        inspected?.plugin.id !== current.pluginId ||
        !inspected.providerSignIn ||
        !canCall("models.authLogin") ||
        !plugin?.enabled ||
        page.presentedEnabled(current.pluginId) === false ||
        state().busy[pluginRowKey(current.pluginId)] ||
        page.consent.getActiveInstall(pluginRowKey(current.pluginId))
      ) {
        return null;
      }
      const search = new URLSearchParams({ connect: "1", plugin: current.pluginId });
      return () => context.navigate("model-providers", { search: `?${search.toString()}` });
    }),
    selectIntent: (intent: "all" | "featured" | "trending") =>
      page.selectDiscovery((current) =>
        selectPluginDiscoveryShelf(current, { intent, category: null }),
      ),
    selectCategory: (category: string | null) =>
      page.selectDiscovery((current) =>
        selectPluginDiscoveryShelf(current, { intent: "all", category }),
      ),
    clearFilters: () => page.selectDiscovery(clearPluginDiscoveryFilters),
    openEntry: (id: string) =>
      context.navigate("plugins", { pathname: pathForPluginCatalogEntry(id, context.basePath) }),
    openSettings: (pluginId: string | null) =>
      context.navigate("plugin-settings", {
        pathname: pluginId
          ? pathForPluginSettings(pluginId, context.basePath)
          : pathForRoute("plugin-settings", context.basePath),
        search: "",
      }),
    selectDetailTab,
    selectSettingsTab(tab: PluginSettingsTab): void {
      page.selectSettingsTab(tab);
      context.replace("plugin-settings", {
        pathname: pathForRoute("plugin-settings", context.basePath),
        search: tab === "advanced" ? "?tab=advanced" : "",
      });
    },
    /** Goes from the settings to the plugin, and from the plugin to the list it came from. */
    back(): void {
      if (page.state.installedDetailTab === "configuration") {
        selectDetailTab("readme");
      } else if (page.surface === "discovery") {
        page.closeCatalogDetail();
      } else {
        const parent = settingsParent();
        page.setState({ detail: null, installedDetailTab: "readme" });
        context.navigate(parent, { pathname: pathForRoute(parent, context.basePath) });
      }
    },
    /** Reads again after a failed read, and saves again after a failed write. */
    retryConfig(cause: "read" | "write" = "read"): void {
      if (cause === "write") {
        void runtime.retry();
        return;
      }
      void runtime.refresh();
      void runtime.refreshSchema();
    },
  };
}

export type PluginsView = ReturnType<typeof createPluginsView>;
