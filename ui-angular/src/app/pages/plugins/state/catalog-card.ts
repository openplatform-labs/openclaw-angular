import { computed, effect, signal, untracked } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import {
  loadPluginDiscoveryDetail,
  type PluginDiscoveryDetailResult,
  type PluginDiscoveryEntry,
  type PluginInstallRequest,
} from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  indexInstalledCatalog,
  installedState,
} from "@ui/pages/plugins/plugin-overview-previews.ts";
import { dictationInstall } from "@ui/pages/plugins/plugins-page-model.ts";
import type { PluginCatalogInput } from "./catalog-results";
import type { PluginRowMessage } from "./plugin-row-message";

registerEnglishCatalog(registerPluginManagementEnglish);

export type PluginCatalogCardInput = Omit<PluginCatalogInput, "discovery"> & {
  plugin: PluginDiscoveryEntry;
  client: GatewayBrowserClient | null;
  canInstall: boolean;
  signInBusy?: boolean;
  onInstall: (id: string, disclosed?: PluginDiscoveryDetailResult) => void;
  onRetryInstall: (id: string) => void;
  onContinueInstall?: (id: string, request: PluginInstallRequest) => void;
  onSignIn?: (pluginId: string, serverName: string) => void;
};

/**
 * One plugin of the catalog. A voice plugin can choose the dictation provider when it is
 * installed, so its details are read and shown before Install is enabled. Call `reveal` when the
 * card comes near the visible area. Call this in an injection context.
 */
export function createPluginCatalogCard(input: () => PluginCatalogCardInput) {
  const view = computed(input);
  const plugin = computed(() => view().plugin);
  const key = computed(() => `install:${plugin().id}`);
  const revealed = signal(false);

  const disclosureTarget = computed(
    () => {
      const { client } = view();
      const { catalog, id, local } = plugin();
      return client && local.action === "install" && catalog.categories.includes("voice")
        ? { client, id }
        : null;
    },
    { equal: (left, right) => left?.client === right?.client && left?.id === right?.id },
  );
  const disclosure = signal<{
    target: NonNullable<ReturnType<typeof disclosureTarget>>;
    detail: PluginDiscoveryDetailResult;
  } | null>(null);
  effect((onCleanup) => {
    const target = disclosureTarget();
    if (!target || !revealed()) {
      return;
    }
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    untracked(() => loadPluginDiscoveryDetail(target.client, target.id, controller.signal)).then(
      (detail) => {
        if (!controller.signal.aborted && detail.plugin.id === target.id) {
          disclosure.set({ target, detail });
        }
      },
      // Install stays disabled here; the page of the plugin shows the failure.
      () => undefined,
    );
  });
  const disclosed = computed(() => {
    const current = disclosure();
    return current && current.target === disclosureTarget() ? current.detail : undefined;
  });

  const inventory = computed(() => view().inventory);
  const installedByCatalogId = computed(() => indexInstalledCatalog(inventory()));
  const state = computed(() => installedState(plugin(), installedByCatalogId()));
  const progress = computed(() => view().installProgress.get(key()));
  const retry = computed(() => progress()?.retry);
  const busy = computed(() => Boolean(view().busy[key()]));
  const message = computed((): PluginRowMessage | undefined => view().messages[key()]);
  const installed = computed(() => {
    const current = progress();
    const installing = current !== undefined && current.finishedAt === undefined;
    return (
      state() !== null &&
      !installing &&
      retry()?.kind !== "reload" &&
      current?.operation !== "reload"
    );
  });
  const canInstall = computed(
    () =>
      view().canInstall &&
      (!disclosureTarget() || disclosed() !== undefined) &&
      !busy() &&
      (retry() !== undefined || (plugin().local.action === "install" && !message()?.savedInstall)),
  );
  const signIn = computed(() => {
    const entry = installedByCatalogId().get(plugin().id);
    if (!entry || !view().onSignIn || !installed() || state() !== "enabled") {
      return null;
    }
    const serverName = entry.mcpAuth?.find((account) => account.state !== "authorized")?.serverName;
    return serverName ? { pluginId: entry.id, serverName } : null;
  });

  return {
    reveal: () => revealed.set(true),
    /** The id for the icon read. */
    iconId: computed(() => plugin().local.pluginId ?? plugin().id),
    summary: computed(() => plugin().catalog.summary || t("pluginsPage.optionalCapability")),
    /** The state to show instead of Install; null offers the installation. */
    installedState: computed(() => (installed() ? state() : null)),
    progress,
    busy,
    canInstall,
    install(): void {
      if (canInstall()) {
        view().onInstall(plugin().id, disclosed());
      }
    },
    retry(): void {
      if (canInstall() && retry()) {
        view().onRetryInstall(plugin().id);
      }
    },
    signIn: computed(() => {
      const target = signIn();
      return target
        ? {
            ...target,
            disabled: view().signInBusy === true,
            label: t("pluginsPage.auth.connectAccount", { name: target.serverName }),
          }
        : null;
    }),
    connect(): void {
      const target = signIn();
      if (target && !view().signInBusy) {
        view().onSignIn?.(target.pluginId, target.serverName);
      }
    },
    notice: computed(() =>
      installed()
        ? plugin().local.publishedOnlyCapabilityMatch
          ? t("pluginsPage.publishedOnlyCapabilityMatch")
          : null
        : (dictationInstall(disclosed())?.notice ?? null),
    ),
    /** Hidden while the installation itself offers a retry. */
    message: computed(() => (retry() ? undefined : message())),
    canContinue: computed(
      () => view().canInstall && !busy() && view().onContinueInstall !== undefined,
    ),
    /** Installs after the reader accepted the policy warning of `message`. */
    continueInstall(): void {
      const { canInstall: allowed, onContinueInstall } = view();
      const request = retry() ? undefined : message()?.installPolicyWarning?.request;
      if (allowed && !busy() && request) {
        onContinueInstall?.(plugin().id, { ...request, acknowledgeInstallPolicyWarning: true });
      }
    },
  };
}

export type PluginCatalogCard = ReturnType<typeof createPluginCatalogCard>;
