import { computed, DestroyRef, inject, signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorReadAccess, readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { resolveEditableSnapshotConfig } from "@ui/lib/config/config-state-model.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import {
  loadPluginCatalog,
  runPluginConfigMutation,
  setPluginEnabled,
} from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveMemoryEngineSelection, selectedEngineId } from "@ui/pages/config/memory-schema.ts";
import { storeSignal } from "../../../core/state/store-signal";
import { memoryAddonPresentations } from "./memory-addon-presentation";
import {
  canSwitchToKnowledge,
  type MemoryCatalog,
  memoryEngineOptions,
  memoryPlugin,
  memoryPluginState,
} from "./memory-catalog";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerPluginManagementEnglish);

const SLOT_PATH = ["plugins", "slots", "memory"];

type GatewayClient = NonNullable<ApplicationContext["gateway"]["snapshot"]["client"]>;
type ById<T> = Readonly<Record<string, T | undefined>>;

/** One connection to one start of the gateway. Compared by identity. */
interface Connection {
  readonly client: GatewayClient | null;
  readonly connected: boolean;
  readonly bootId: string | undefined;
}

interface UpgradeNotice {
  readonly message: string;
  readonly kind: "saved" | "blocked" | "failed";
  /** The settings it is about. It goes away with them. */
  readonly snapshotHash: string | null | undefined;
}

export interface MemoryAddonRow {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly state: ReturnType<typeof memoryPluginState>;
  /** Null where it cannot be changed. */
  readonly checked: boolean | null;
  readonly saving: boolean;
  readonly error: string | null;
  readonly notice: string | null;
  /** For `accept` of the switch, which then follows `checked` alone. */
  readonly change: (enabled: boolean) => false;
}

/** The engine of the agent memory, its add-ons, and the way from Memory Core to Knowledge. */
export function createMemory(
  context: Pick<ApplicationContext, "gateway" | "runtimeConfig" | "settingsAgentSelection">,
  page: {
    readonly config: () => Record<string, unknown>;
    readonly mutationDisabled: () => boolean;
  },
) {
  const { gateway, runtimeConfig, settingsAgentSelection } = context;
  const snapshot = storeSignal(gateway, () => gateway.snapshot);
  const runtime = storeSignal(runtimeConfig, () => runtimeConfig.state);
  const agentId = storeSignal(
    settingsAgentSelection,
    () => settingsAgentSelection.state.selectedId,
    { equal: Object.is },
  );
  const admin = computed(() => readGatewayOperatorAccess(snapshot()).canAdmin);
  const currentBootId = () => gateway.snapshot.hello?.server?.bootId;

  const catalog = signal<MemoryCatalog>({ kind: "unavailable" });
  const catalogRefuses = () => {
    const current = catalog();
    return current.kind === "ready" && !current.mutationAllowed;
  };
  const engine = computed(() => selectedEngineId(resolveMemoryEngineSelection(page.config())));

  /** What a running change will lead to, shown until the gateway confirms or refuses it. */
  const enginePreview = signal<{ readonly id: string } | null>(null);
  const addonPreviews = signal<ById<{ readonly enabled: boolean }>>({});
  const engineOutcome = signal<{ kind: "error" | "warning"; message: string } | null>(null);
  const addonErrors = signal<ById<string>>({});
  const addonNotices = signal<ById<{ message: string; bootId: string | undefined }>>({});
  const refreshWarnings = signal<ById<string>>({});
  const upgradeNotice = signal<UpgradeNotice | null>(null);
  const upgrade = signal<Connection | null>(null);

  let connection: Connection | null = null;
  let connectionEpoch = 0;
  let catalogRequest = 0;
  let pluginGeneration: number | undefined;
  /** Replaced when running changes no longer have a place on the page. */
  let presentation = {};
  /** The last change of each add-on. Only it may set the notice. */
  const addonOperations = new Map<string, object>();

  function retirePreviews(): void {
    presentation = {};
    enginePreview.set(null);
    addonPreviews.set({});
  }

  async function loadCatalog(client: GatewayClient, at: Connection): Promise<void> {
    const request = ++catalogRequest;
    let next: MemoryCatalog = { kind: "unavailable" };
    try {
      const { plugins, mutationAllowed } = await loadPluginCatalog(client);
      next = { kind: "ready", plugins, mutationAllowed };
    } catch {
      // The rows say that nothing is known.
    }
    if (connection !== at || request !== catalogRequest) return;
    if (next.kind === "ready" && !next.mutationAllowed) retirePreviews();
    catalog.set(next);
  }

  async function reloadCatalog(): Promise<void> {
    if (connection?.connected && connection.client) {
      await loadCatalog(connection.client, connection);
    }
  }

  function followGateway(): void {
    const { client, hello, phase, pluginCapabilities } = gateway.snapshot;
    if (!readGatewayOperatorAccess(gateway.snapshot).canAdmin) retirePreviews();
    const connected = phase === "connected";
    const readable = connected && hasOperatorReadAccess(hello?.auth ?? null);
    const bootId = hello?.server?.bootId;
    const pluginsChanged = pluginCapabilities?.generation !== pluginGeneration;
    pluginGeneration = pluginCapabilities?.generation;
    if (
      connection?.client === client &&
      connection.connected === connected &&
      connection.bootId === bootId
    ) {
      if (pluginsChanged && client && readable) void loadCatalog(client, connection);
      return;
    }
    connection = { client, connected, bootId };
    connectionEpoch += 1;
    retirePreviews();
    upgrade.set(null);
    upgradeNotice.set(null);
    engineOutcome.set(null);
    refreshWarnings.set({});
    if (!client || !readable) {
      catalog.set({ kind: "unavailable" });
      return;
    }
    catalog.set({ kind: "loading" });
    addonNotices.update((notices) =>
      Object.fromEntries(
        Object.entries(notices).filter(([, notice]) => notice?.bootId && notice.bootId === bootId),
      ),
    );
    void loadCatalog(client, connection);
  }

  const stop = gateway.subscribe(followGateway);
  followGateway();
  inject(DestroyRef).onDestroy(() => {
    stop();
    connection = null;
    addonOperations.clear();
  });

  const canDispatch = (at: Connection) =>
    connection === at &&
    !page.mutationDisabled() &&
    !catalogRefuses() &&
    readGatewayOperatorAccess(gateway.snapshot).canAdmin;

  /** Says that the settings of the gateway could not be read again, or that they were. */
  function reportRefresh(at: Connection, error: string | null, addon?: string): void {
    if (connection !== at) return;
    if (!error) {
      refreshWarnings.set({});
      if (engineOutcome()?.kind === "warning") engineOutcome.set(null);
      return;
    }
    const message = t("pluginsPage.configRefreshFailed", { error });
    if (addon) {
      refreshWarnings.update((warnings) => ({ ...warnings, [addon]: message }));
    } else {
      engineOutcome.set({ kind: "warning", message });
    }
  }

  async function changeEngine(id: string): Promise<void> {
    if (enginePreview() || page.mutationDisabled() || catalogRefuses()) return;
    const selected = engine();
    if (id === (selected ?? "") && (!id || memoryPluginState(catalog(), id) === "enabled")) return;
    engineOutcome.set(null);
    if (!id) {
      runtimeConfig.patchForm(SLOT_PATH, "none");
      return;
    }
    const at = connection;
    if (!at?.connected || !at.client) return;
    const shown = presentation;
    const preview = { id };
    enginePreview.set(preview);
    try {
      const { refreshError } = await runPluginConfigMutation(
        runtimeConfig,
        at.client,
        (client) => setPluginEnabled(client, id, true),
        { canDispatch: () => canDispatch(at) },
      );
      if (shown === presentation) reportRefresh(at, refreshError);
      await reloadCatalog();
    } catch (error) {
      if (connection === at && shown === presentation) {
        engineOutcome.set({ kind: "error", message: formatUiError(error) });
      }
    } finally {
      if (enginePreview() === preview) enginePreview.set(null);
    }
  }

  async function changeAddon(id: string, enabled: boolean): Promise<void> {
    const at = connection;
    const state = memoryPluginState(catalog(), id);
    if (
      addonPreviews()[id] ||
      !at?.connected ||
      !at.client ||
      !canDispatch(at) ||
      (state !== "enabled" && state !== "disabled")
    ) {
      return;
    }
    const operation = {};
    addonOperations.set(id, operation);
    addonErrors.update((errors) => ({ ...errors, [id]: undefined }));
    refreshWarnings.update((warnings) => ({ ...warnings, [id]: undefined }));
    const shown = presentation;
    const preview = { enabled };
    addonPreviews.update((previews) => ({ ...previews, [id]: preview }));
    try {
      const { value, refreshError } = await runPluginConfigMutation(
        runtimeConfig,
        at.client,
        async (client) => {
          const bootId = currentBootId();
          return { result: await setPluginEnabled(client, id, enabled), bootId };
        },
        { canDispatch: () => canDispatch(at) },
      );
      if (addonOperations.get(id) === operation) {
        if (shown === presentation) reportRefresh(at, refreshError, id);
        const { bootId, result } = value;
        const message = ("warnings" in result ? (result.warnings ?? []) : []).join(" ");
        const now = currentBootId();
        const sameBoot = bootId && now ? bootId === now : connection === at;
        addonNotices.update((notices) => ({
          ...notices,
          [id]: message && sameBoot ? { message, bootId } : undefined,
        }));
      }
      await reloadCatalog();
    } catch (error) {
      if (connection === at && shown === presentation) {
        addonErrors.update((errors) => ({ ...errors, [id]: formatUiError(error) }));
      }
    } finally {
      if (addonOperations.get(id) === operation) addonOperations.delete(id);
      if (addonPreviews()[id] === preview) {
        addonPreviews.update((previews) => ({ ...previews, [id]: undefined }));
      }
    }
  }

  const addonPresentations = memoryAddonPresentations.map((addon) => ({
    ...addon,
    change: (enabled: boolean): false => {
      void changeAddon(addon.id, enabled);
      return false;
    },
  }));

  const notice = computed(() => {
    const current = upgradeNotice();
    return current?.snapshotHash === runtime().configSnapshot?.hash ? current : null;
  });
  const offered = computed(() => {
    const id = agentId();
    const current = notice();
    runtime();
    return (
      Boolean(id) &&
      (!current || current.kind === "failed") &&
      admin() &&
      runtimeConfig.canPatch &&
      canSwitchToKnowledge(page.config(), id ?? "", catalog())
    );
  });

  async function switchToKnowledge(): Promise<void> {
    const at = connection;
    const id = agentId();
    if (!at?.client || !id || !offered() || upgrade() || !canDispatch(at)) return;
    upgrade.set(at);
    upgradeNotice.set(null);
    let snapshotHash = runtimeConfig.state.configSnapshot?.hash;
    try {
      const { value, refreshError } = await runPluginConfigMutation(
        runtimeConfig,
        at.client,
        async (client) => {
          const saved = runtimeConfig.state.configSnapshot;
          snapshotHash = saved?.hash;
          const config = resolveEditableSnapshotConfig(saved);
          if (!config || !saved?.hash || !canSwitchToKnowledge(config, id, catalog())) {
            throw new Error(t("memoryPage.upgrade.failed"));
          }
          return client.request<{ blocked: "restart" | "notes" | "sessions" | null }>(
            "memory.knowledgeImport.start",
            { baseHash: saved.hash },
          );
        },
        { canDispatch: () => upgrade() === at && canDispatch(at) },
      );
      if (upgrade() !== at) return;
      if (value.blocked) {
        const message = t(`memoryPage.upgrade.${value.blocked}`);
        upgradeNotice.set({ snapshotHash, kind: "blocked", message });
      } else if (refreshError) {
        const message = t("memoryPage.upgrade.refresh");
        upgradeNotice.set({ snapshotHash, kind: "saved", message });
      }
    } catch {
      if (upgrade() !== at) return;
      const message = t("memoryPage.upgrade.failed");
      upgradeNotice.set({ snapshotHash, kind: "failed", message });
      await runtimeConfig.refresh({ background: true }).catch(() => undefined);
    } finally {
      if (upgrade() === at) upgrade.set(null);
    }
  }

  const shownEngine = computed(() => enginePreview()?.id ?? engine());
  const options = computed(() => memoryEngineOptions(catalog(), shownEngine()));
  const engineBlocked = computed(() => page.mutationDisabled() || catalogRefuses());

  return {
    admin,
    agentId,
    catalog: catalog.asReadonly(),
    catalogLoading: computed(() => catalog().kind === "loading"),
    /** Another number for every connection, so that answers of the one before can be refused. */
    connectionEpoch: () => connectionEpoch,

    engine: {
      /** Empty for "off". */
      value: computed(() => shownEngine() ?? ""),
      options,
      available: computed(() => options().length > 0),
      blocked: engineBlocked,
      saving: computed(() => enginePreview() !== null),
      /** Selected, but the plugin itself is off. */
      disabled: computed(
        () => !enginePreview() && memoryPluginState(catalog(), engine()) === "disabled",
      ),
      outcome: engineOutcome.asReadonly(),
      /** For `accept` of the list, which then follows `value` alone. */
      choose: (id: string): false => {
        void changeEngine(id);
        return false;
      },
      enable: () => void changeEngine(engine() ?? ""),
    },

    addons: computed((): readonly MemoryAddonRow[] => {
      const current = catalog();
      const changeable =
        admin() && !page.mutationDisabled() && current.kind === "ready" && current.mutationAllowed;
      const knowledge = shownEngine() === "knowledge";
      return addonPresentations.map(({ id, labelKey, knowledgeKey, change }) => {
        const state = memoryPluginState(current, id);
        const preview = addonPreviews()[id];
        const known = state === "enabled" || state === "disabled";
        const notes = [addonNotices()[id]?.message, refreshWarnings()[id]].filter(Boolean);
        return {
          id,
          label: t(labelKey),
          description: knowledge ? t(knowledgeKey) : (memoryPlugin(current, id)?.description ?? id),
          state,
          checked: changeable && known ? (preview?.enabled ?? state === "enabled") : null,
          saving: Boolean(preview),
          error: (preview ? undefined : addonErrors()[id]) ?? null,
          notice: notes.join(" ") || null,
          change,
        };
      });
    }),

    upgrade: {
      offered,
      running: computed(() => upgrade() !== null),
      notice,
      disabled: page.mutationDisabled,
      start: () => void switchToKnowledge(),
    },
    /** The plugin of this engine reports its own import. */
    usesKnowledge: computed(() => engine() === "knowledge"),
  };
}

export type MemoryState = ReturnType<typeof createMemory>;
