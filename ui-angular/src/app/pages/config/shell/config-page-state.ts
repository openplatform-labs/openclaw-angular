import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import { asNullableRecord as asConfigRecord } from "@openclaw/normalization-core/record-coerce";
import { createChangeListeners } from "@openclaw-src/shared/listeners.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { titleForRoute } from "@ui/app-navigation.ts";
import { pathForRoute, sameRouteLocation } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import {
  claimControlUiAppOpen,
  claimControlUiSettingsOpen,
  classifyControlUiErrorOutcome,
} from "@ui/app/interaction-timing.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import {
  normalizeCatalogOpenTarget,
  normalizeTextScale,
  UI_APPEARANCE_DEFAULTS,
} from "@ui/app/settings.ts";
import type { WebPushPreferencesResult } from "@ui/app/web-push.runtime.ts";
import {
  loadStoredHiddenSessionCatalogIds,
  setStoredSessionCatalogHidden,
  SIDEBAR_HIDDEN_SESSION_CATALOGS_CHANGED_EVENT,
} from "@ui/components/app-sidebar-session-types.ts";
import { getLobsterdex, subscribeLobsterdex } from "@ui/components/lobster-dex.ts";
import { LOBSTER_PET_PALETTES } from "@ui/components/lobster-pet-palettes.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { resolveControlUiServerQueueMode } from "@ui/lib/chat/follow-up-mode.ts";
import { configRawForDisplay } from "@ui/lib/config/config-draft-model.ts";
import { configSecretFields } from "@ui/lib/config/config-secret-fields.ts";
import {
  currentConfigRead,
  currentDisplayRuntimeConfig,
} from "@ui/lib/config/config-state-model.ts";
import { modelSettingPrimary, readModelSetting } from "@ui/lib/model-setting.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { projectOwner, projectSource } from "@ui/lib/reactive/projection.ts";
import { createAppearanceCatalogs } from "@ui/pages/config/appearance-catalogs.ts";
import { createConfigPagePreferences } from "@ui/pages/config/config-page-preferences.ts";
import {
  hasConfigPageDisplay,
  isAppearanceDataTarget,
} from "@ui/pages/config/config-page-reads.ts";
import {
  ADVANCED_EXCLUDED_SECTIONS,
  configSectionKeysForPage,
  configSelectionFromSearch,
  defaultConfigSelection,
  normalizeConfigSelection,
  type ConfigPageId,
  type ConfigSelection,
} from "@ui/pages/config/config-sections.ts";
import { CustomThemeImportOwner } from "@ui/pages/config/custom-theme-import-owner.ts";
import { importCustomThemeFromUrl } from "@ui/pages/config/custom-theme-import.ts";
import { createMediaDevicePreferences } from "@ui/pages/config/media-device-discovery.ts";
import { canonicalMemoryRouteLocation } from "@ui/pages/config/memory-schema.ts";
import {
  configTargetIdFromHash,
  type ConfigRouteData,
  type ConfigRouteSource,
} from "@ui/pages/config/route-data.ts";
import {
  buildSessionObserverTogglePatch,
  buildSessionObserverUtilityModelPatch,
  type SessionObserverModelSelection,
} from "@ui/pages/config/session-observer-settings.ts";
import {
  createConfigViewState,
  type ConfigFormMode,
  type ConfigViewState,
} from "@ui/pages/config/view-state.ts";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { createConfigUpdatesPresentation } from "../updates/updates-presentation";
import { createConfigPageModels } from "./config-page-models";
import { visibleConfigSchema } from "./config-schema";
import { createReadView } from "./read-view";

registerEnglishCatalog(registerSettingsEnglish);

type RuntimeConfig = ApplicationContext["runtimeConfig"];
type ConfigPath = Array<string | number>;

export type ConfigPageRoute = { pageId: ConfigPageId; routeData: ConfigRouteData | null };

const COUNTDOWN_INTERVAL_MS = 1_000;

/**
 * State of the settings pages that edit the gateway configuration. One instance serves all of them
 * while the user moves between them. Port of ui/src/pages/config/config-page-state.ts; needs an
 * injection context, and ends with it. Edits go through context.runtimeConfig, which keeps the
 * draft, its base hash and the redacted values.
 */
export function createConfigPage(context: ApplicationContext, route: () => ConfigPageRoute) {
  const agents = projectOwner(context.agents, (owner) => owner.state);
  const identities = projectOwner(context.agentIdentity, (owner) => owner);
  const applicationConfig = projectOwner(context.config, (owner) => owner.current);
  const lobsterdex = projectSource(subscribeLobsterdex, {
    read: getLobsterdex,
    subscribe: (subscribe, notify) => subscribe(notify),
    equality: "revision",
  });
  const webPush = projectOwner(context.webPush, (owner) => owner.snapshot);
  const notifications = context.nativeNotifications
    ? projectOwner(context.nativeNotifications, (owner) => owner.snapshot)
    : null;
  const revision = signal(0);
  const invalidate = () => untracked(() => revision.update((value) => value + 1));
  const rawSchema = computed(() => {
    revision();
    return context.runtimeConfig.state.configSchema;
  });
  const openclawIdEnabled = computed(() => applicationConfig.read().openclawIdEnabled === true);
  const schema = computed(() => visibleConfigSchema(rawSchema(), openclawIdEnabled()));
  const themeCatalog = signal<ApplicationContext["theme"]["catalog"]>(undefined);
  const lobsterdexEnabled = signal(context.theme.branding.lobsterdex);
  const formModes = signal<Partial<Record<ConfigPageId, ConfigFormMode>>>({});
  const selections = signal<Partial<Record<ConfigPageId, ConfigSelection>>>({});

  let pageId: ConfigPageId = "advanced";
  let routeData: ConfigRouteData | null = null;
  let routeInitialized = false;
  let normalizedMemoryLocation = "";
  const routeListeners = createChangeListeners();
  const admittedRoute: ConfigRouteSource = {
    read: () => routeData,
    subscribe: routeListeners.subscribe,
  };
  let connected = false;
  let appearanceDataRequested = false;
  let appearanceImportRequested = false;
  let readingTheme = false;
  const settings = () => context.theme.settings;
  const preferences = createConfigPagePreferences(context, invalidate);
  let hiddenSessionCatalogIds = loadStoredHiddenSessionCatalogIds();

  const observerModels = createConfigPageModels({
    invalidate,
    gateway: () => context.gateway,
    active: () => connected && pageId === "appearance" && appearanceDataRequested,
    selectedAgent: () => context.settingsAgentSelection.state.selectedId,
  });
  const catalogs = createAppearanceCatalogs(invalidate);
  /** Ids of the installed plugins. Null value: not known. */
  const sessionSourcePlugins = createReadView(
    () => {
      revision();
      return catalogs.pluginsRead.value;
    },
    (catalog): ReadonlySet<string> =>
      new Set(catalog.plugins.filter((plugin) => plugin.installed).map((plugin) => plugin.id)),
  );
  const sessionCatalogLabels = createReadView(
    () => {
      revision();
      return catalogs.labelsRead.value;
    },
    (catalog): ReadonlyMap<string, string> =>
      new Map(catalog.catalogs.map((entry) => [entry.id, entry.label])),
  );
  const themeImport = new CustomThemeImportOwner(invalidate);
  let configViewState: ConfigViewState = createConfigViewState();
  let runtimeConfigSource: RuntimeConfig | null = null;

  let commandLifetime = Promise.withResolvers<void>();
  /** Commands of an earlier presentation go on, but no longer report to this page. */
  function retireCommands() {
    commandLifetime.resolve();
    commandLifetime = Promise.withResolvers<void>();
  }

  const updates = createConfigUpdatesPresentation(context);
  const mediaDeviceOwner = createMediaDevicePreferences(
    (videoDeviceId) => preferences.apply({ realtimeTalkVideoDeviceId: videoDeviceId }),
    invalidate,
  );
  let previousGateway: ApplicationContext["gateway"] | null = null;
  let previousClient: GatewayBrowserClient | null = null;
  let previousHello: unknown;
  let previousPhase: string | null = null;
  const countdown = createVisiblePoll(COUNTDOWN_INTERVAL_MS, invalidate);

  function nowMs() {
    revision();
    return Date.now();
  }

  const configObject = computed(
    () => {
      revision();
      const { configForm, configSnapshot } = context.runtimeConfig.state;
      return asConfigRecord(configForm ?? configSnapshot?.config) ?? {};
    },
    { equal: () => false },
  );

  function mutationBusy() {
    revision();
    const { state } = context.runtimeConfig;
    return (
      !state.connected ||
      state.configSaving ||
      state.configApplying ||
      updates.busy() ||
      context.overlays.snapshot.updateStatusRefreshing ||
      !hasOperatorAdminAccess(context.gateway.snapshot.hello?.auth ?? null)
    );
  }

  function mutationDisabled() {
    return (
      mutationBusy() || context.runtimeConfig.state.configLoading || !context.runtimeConfig.canSet
    );
  }

  function applyMemoryRoute(data: ConfigRouteData) {
    const routeAgentId = new URLSearchParams(data.search).get("agent")?.trim();
    const intent = data.agentSelectionIntent;
    const agentSelection = context.settingsAgentSelection;
    if (
      routeAgentId &&
      intent?.owner === agentSelection &&
      intent.revision === agentSelection.intentRevision
    ) {
      agentSelection.set(routeAgentId);
    }
    const canonical = canonicalMemoryRouteLocation(data, context.basePath);
    if (!canonical) {
      normalizedMemoryLocation = "";
      return;
    }
    const source = `${data.pathname}${data.search}${data.hash}`;
    if (normalizedMemoryLocation !== source) {
      normalizedMemoryLocation = source;
      context.replace("memory", canonical);
    }
  }

  function updateRoute(nextPageId: ConfigPageId, nextRouteData: ConfigRouteData | null) {
    if (routeInitialized && nextPageId === pageId && nextRouteData === routeData) {
      return;
    }
    routeInitialized = true;
    retireCommands();
    if (pageId === "appearance" && nextPageId !== "appearance") {
      themeImport.retireImport();
      mediaDeviceOwner.retire();
      appearanceDataRequested = false;
      appearanceImportRequested = false;
    }
    abortRequests();
    pageId = nextPageId;
    routeData = nextRouteData;
    if (pageId !== "memory") {
      normalizedMemoryLocation = "";
    } else if (routeData) {
      applyMemoryRoute(routeData);
    }
    const selection = routeData
      ? normalizeConfigSelection(pageId, routeData.section, null)
      : configSelectionFromSearch(pageId, globalThis.location?.search ?? "");
    selections.update((current) => ({ ...current, [nextPageId]: selection }));
    const targetBlockId =
      routeData?.targetBlockId ?? configTargetIdFromHash(globalThis.location?.hash ?? "");
    appearanceDataRequested ||= pageId === "appearance" && isAppearanceDataTarget(targetBlockId);
    synchronize();
    invalidate();
    routeListeners.publish();
  }

  function hiddenSessionCatalogsChanged() {
    hiddenSessionCatalogIds = loadStoredHiddenSessionCatalogIds();
    refresh();
  }

  function abortRequests() {
    observerModels.retire();
    catalogs.retire();
  }

  function synchronizeConnection() {
    const { gateway } = context;
    const { snapshot } = gateway;
    if (
      gateway === previousGateway &&
      snapshot.client === previousClient &&
      snapshot.hello === previousHello &&
      snapshot.phase === previousPhase
    ) {
      return;
    }
    retireCommands();
    abortRequests();
    observerModels.reset();
    resetConfigViewState();
    updates.reset();
    previousGateway = gateway;
    previousClient = snapshot.client;
    previousHello = snapshot.hello;
    previousPhase = snapshot.phase;
  }

  function synchronize() {
    if (!connected) {
      return;
    }
    synchronizeConnection();
    const { snapshot, connection } = context.gateway;
    synchronizeRuntimeConfig(context.runtimeConfig);
    themeImport.synchronize(connection.gatewayUrl, settings().customTheme?.importedAt);
    observerModels.synchronize();
    catalogs.synchronize(
      pageId === "appearance" && appearanceDataRequested,
      snapshot,
      context.settingsAgentSelection.state.selectedId,
      hiddenSessionCatalogIds,
    );
    updates.synchronize(pageId);
    synchronizeTheme();
    synchronizeCountdown();
    if (pageId === "appearance") {
      mediaDeviceOwner.load();
      if (snapshot.phase === "connected") {
        void context.agentIdentity.ensure([context.agentSelection.state.selectedId]);
      }
    }
  }

  /**
   * Reading the catalog or the branding may request a theme and tell every subscriber at once,
   * so no computed does it.
   */
  function synchronizeTheme() {
    if (readingTheme) {
      return;
    }
    readingTheme = true;
    try {
      lobsterdexEnabled.set(context.theme.branding.lobsterdex);
      themeCatalog.set(pageId === "appearance" ? context.theme.catalog : undefined);
    } finally {
      readingTheme = false;
    }
  }

  function synchronizeCountdown() {
    const overlays = context.overlays.snapshot;
    const campaign = overlays.updateSchedule?.campaign;
    const ticking =
      pageId === "updates" &&
      (campaign?.state === "countdown" ||
        campaign?.state === "waiting-for-idle" ||
        (overlays.updateRunLive && overlays.updateRun?.status === "running"));
    if (ticking) {
      countdown.start();
    } else {
      countdown.stop();
    }
  }

  function requestAppearanceData() {
    if (pageId === "appearance" && !appearanceDataRequested) {
      appearanceDataRequested = true;
      refresh();
    }
  }

  function requestAppearanceImport() {
    if (pageId === "appearance" && !appearanceImportRequested) {
      appearanceImportRequested = true;
      refresh();
    }
  }

  function synchronizeRuntimeConfig(runtimeConfig: RuntimeConfig) {
    const sourceChanged = runtimeConfig !== runtimeConfigSource;
    if (sourceChanged) {
      retireCommands();
      if (runtimeConfigSource) {
        themeImport.retireImport();
      }
      runtimeConfigSource = runtimeConfig;
      resetConfigViewState();
    }
    const selection = untracked(selections)[pageId] ?? defaultConfigSelection(pageId);
    const { state } = runtimeConfig;
    const displayReady = hasConfigPageDisplay(runtimeConfig, pageId, selection.activeSection);
    if (displayReady || state.configSnapshot !== null) {
      (claimControlUiSettingsOpen() ?? claimControlUiAppOpen())?.finish("ok");
    }
    if (
      (!displayReady || appearanceDataRequested || appearanceImportRequested) &&
      (sourceChanged ||
        (!state.configSnapshot && !state.configLoading && !currentConfigRead(state)))
    ) {
      loadRuntimeConfig(runtimeConfig);
    }
    if (
      pageId !== "updates" &&
      (!displayReady || appearanceDataRequested) &&
      !state.configSchema &&
      !runtimeConfig.schemaRead
    ) {
      void runtimeConfig.ensureSchemaLoaded().catch(() => undefined);
    }
  }

  function loadRuntimeConfig(runtimeConfig: RuntimeConfig) {
    const timing =
      claimControlUiSettingsOpen() ??
      (context.gateway.snapshot.phase === "connected" ? claimControlUiAppOpen() : null);
    const expectedPageId = pageId;
    const left = () =>
      untracked(route).pageId !== expectedPageId || runtimeConfig !== runtimeConfigSource;
    runtimeConfig.ensureLoaded().then(
      () => {
        if (left()) {
          timing?.cancel();
        } else {
          timing?.finish(runtimeConfig.state.configSnapshot !== null ? "ok" : "error");
        }
      },
      (error: unknown) => {
        const outcome = left() ? null : classifyControlUiErrorOutcome(error);
        if (outcome) {
          timing?.finish(outcome);
        } else {
          timing?.cancel();
        }
      },
    );
  }

  /** Forgets revealed secrets and the diff, which holds values of the draft. */
  function resetConfigViewState() {
    configViewState = createConfigViewState();
    invalidate();
  }

  function refresh() {
    synchronize();
    invalidate();
  }

  const appearanceProps = () => {
    const agentId = context.agentSelection.state.selectedId;
    const agent = agents.read().agentsList?.agents.find((entry) => entry.id === agentId);
    const unlocked = lobsterdex.read();
    const current = settings();
    return {
      ...preferences.read(),
      appearanceDataRequested,
      onAppearanceDataNeeded: requestAppearanceData,
      hasCustomTheme: Boolean(current.customTheme),
      customThemeLabel: current.customTheme?.label ?? null,
      customThemeSourceUrl: current.customTheme?.sourceUrl ?? null,
      customThemeImportUrl: themeImport.snapshot.url,
      customThemeImportCompletion: themeImport.completedImport,
      customThemeImportMessage: themeImport.snapshot.message,
      customThemeImportExpanded: themeImport.snapshot.expanded,
      onCustomThemeImportFocus: requestAppearanceImport,
      onCustomThemeImportUrlChange: (next: string) => {
        requestAppearanceImport();
        themeImport.setUrl(next);
      },
      onImportCustomTheme: () => {
        requestAppearanceImport();
        return themeImport.import({
          config: context.runtimeConfig.state,
          hasCustomTheme: Boolean(settings().customTheme),
          readTheme: () => settings().theme,
          load: importCustomThemeFromUrl,
          apply: (customTheme, activate) =>
            preferences.apply({ customTheme }, activate ? "custom" : settings().theme),
          messages: {
            blocked: (reason) =>
              t(reason === "loading" ? "common.loading" : "common.unsavedChanges"),
            imported: (label) => t("configPage.themeImported", { name: label }),
          },
        });
      },
      onClearCustomTheme: () =>
        themeImport.clear({
          apply: () =>
            preferences.apply(
              { customTheme: undefined },
              settings().theme === "custom" ? "claw" : settings().theme,
            ),
          message: t("configPage.themeRemoved"),
        }),
      onOpenCustomThemeImport: () => {
        requestAppearanceImport();
        themeImport.open();
      },
      tabIcon: current.tabIcon,
      lobsterdexEnabled: lobsterdexEnabled(),
      tabIconAgentAvatar: agent
        ? resolveAgentAvatarUrl(agent, identities.read().get(agentId))
        : null,
      tabIconLobsters: LOBSTER_PET_PALETTES.filter((palette) => unlocked.has(palette.id)),
      textScale: current.textScale ?? UI_APPEARANCE_DEFAULTS.textScale,
      textScaleOverridden: current.textScale !== undefined,
      setTextScale: (value: number) =>
        preferences.apply({
          textScale:
            value === UI_APPEARANCE_DEFAULTS.textScale ? undefined : normalizeTextScale(value),
        }),
      sidebarLiveActivity:
        current.sidebarLiveActivity ?? UI_APPEARANCE_DEFAULTS.sidebarLiveActivity,
      hiddenSessionCatalogIds,
      hiddenSessionCatalogLabels: sessionCatalogLabels(),
      setSessionCatalogHidden: setStoredSessionCatalogHidden,
      terminalFontFamily: current.terminalFontFamily,
      setTerminalFontFamily: (value: string | undefined) =>
        preferences.apply({ terminalFontFamily: value }),
      chatMessageMaxWidth: current.chatMessageMaxWidth,
      chatShowTaskProgress:
        current.chatShowTaskProgress ?? UI_APPEARANCE_DEFAULTS.chatShowTaskProgress,
      openGitHubLinksExternally:
        current.openGitHubLinksExternally ?? current.openLinksExternally === true,
      openLinksExternally: current.openLinksExternally === true,
      openLinksInControlUiBrowser: current.openLinksInControlUiBrowser === true,
      chatCollapseTaskProgress: current.chatCollapseTaskProgress === true,
      lobsterPetVisits: current.lobsterPetVisits ?? UI_APPEARANCE_DEFAULTS.lobsterPetVisits,
      sessionDeleteConfirm:
        current.sessionDeleteConfirm ?? UI_APPEARANCE_DEFAULTS.sessionDeleteConfirm,
      lobsterPetSounds: current.lobsterPetSounds ?? UI_APPEARANCE_DEFAULTS.lobsterPetSounds,
      lobsterdexHref: pathForRoute("lobsterdex", context.basePath),
      onOpenLobsterdex: () => context.navigate("lobsterdex"),
      serverQueueMode: resolveControlUiServerQueueMode(
        currentDisplayRuntimeConfig(context.runtimeConfig.state),
        { configNeedsApply: context.runtimeConfig.state.configNeedsApply },
      ),
      catalogOpenTarget: normalizeCatalogOpenTarget(current.catalogOpenTarget),
      pluginsHref: pathForRoute("plugin-settings", context.basePath),
      sessionSourcePlugins: sessionSourcePlugins(),
      microphone: {
        ...mediaDeviceOwner.devices.microphone,
        selectedDeviceId: current.realtimeTalkInputDeviceId ?? "",
      },
      onMicrophoneRefresh: () => void mediaDeviceOwner.refresh("microphone", true),
      onMicrophoneSelect: (deviceId: string) =>
        preferences.apply({ realtimeTalkInputDeviceId: deviceId.trim() || undefined }),
      camera: {
        ...mediaDeviceOwner.devices.camera,
        selectedDeviceId: current.realtimeTalkVideoDeviceId ?? "",
      },
      onCameraRefresh: () => void mediaDeviceOwner.refresh("camera", true),
      onCameraSelect: mediaDeviceOwner.selectCamera,
    };
  };

  const sessionObserverProps = () => {
    const { runtimeConfig } = context;
    const { state } = runtimeConfig;
    const config = configObject();
    const controlUi = asConfigRecord(asConfigRecord(config["gateway"])?.["controlUi"]);
    const defaults = asConfigRecord(asConfigRecord(config["agents"])?.["defaults"]);
    const utilityModel = readModelSetting(defaults?.["utilityModel"]);
    const lifetime = commandLifetime.promise;
    const reportFailure = (saved: boolean) => {
      if (!saved && lifetime === commandLifetime.promise && state.lastError) {
        throw new Error(state.lastError);
      }
      return saved;
    };
    return {
      sessionObserverEnabled: controlUi?.["sessionObserver"] !== false,
      sessionObserverUtilityModel: modelSettingPrimary(utilityModel),
      sessionObserverResolvedModel: observerModels.resolvedModel,
      sessionObserverModels: observerModels.models(),
      sessionObserverModelsScope: observerModels.scope,
      sessionObserverModelsUnavailable: observerModels.unavailable,
      sessionObserverDisabled:
        mutationBusy() || state.configLoading || state.configSnapshot === null,
      setSessionObserverEnabled: async (enabled: boolean) =>
        reportFailure(
          await runtimeConfig.patch({
            raw: buildSessionObserverTogglePatch(enabled),
            note: t("configView.sessionObserver.toggleNote"),
          }),
        ),
      setSessionObserverUtilityModel: async (selection: SessionObserverModelSelection) => {
        const retired = commandLifetime.promise;
        const saved = reportFailure(
          await runtimeConfig.patch({
            raw: buildSessionObserverUtilityModelPatch(selection, utilityModel),
            note: t("configView.sessionObserver.modelNote"),
            replacePaths: ["agents.defaults.utilityModel.fallbacks"],
          }),
        );
        if (saved && retired === commandLifetime.promise) {
          await observerModels.refreshStatus();
        }
        return saved;
      },
    };
  };

  const notificationProps = () => ({
    nativeNotifications: notifications?.read(),
    onNativeNotificationsRequestPermission: () => context.nativeNotifications?.requestPermission(),
    onNativeNotificationsSendTest: () => context.nativeNotifications?.sendTest(),
    webPush: { ...webPush.read() },
    notificationAgents: { ...agents.read() },
    onNotificationAgentsLoad: () => void context.agents.ensureList(),
    onWebPushSubscribe: () => context.webPush.run({ kind: "enable" }),
    onWebPushUnsubscribe: () => context.webPush.run({ kind: "disable" }),
    onWebPushTest: () => context.webPush.run({ kind: "test" }),
    onWebPushSetUserPreferences: (value: WebPushPreferencesResult["user"], field?: "agentIds") =>
      context.webPush.run({ kind: "set", scope: "user", preferences: value, field }),
    onWebPushSetDevicePreferences: (
      value: WebPushPreferencesResult["device"],
      field?: "agentIds",
    ) => context.webPush.run({ kind: "set", scope: "device", preferences: value, field }),
  });

  /** An edit of the draft ends a theme import, which would otherwise save over it. */
  const editing =
    <Args extends unknown[]>(edit: (...args: Args) => void) =>
    (...args: Args): void => {
      themeImport.retireForConfigMutation(t("common.unsavedChanges"));
      edit(...args);
    };

  const editorProps = () => {
    const { pageId: renderPageId, routeData: renderRouteData } = route();
    const { runtimeConfig } = context;
    const { state } = runtimeConfig;
    const includeSections = configSectionKeysForPage(renderPageId);
    const formMode = formModes()[renderPageId] ?? "form";
    const rawDraftPending = state.configFormMode === "raw" && state.configFormDirty;
    const selection =
      selections()[renderPageId] ??
      (renderRouteData
        ? normalizeConfigSelection(renderPageId, renderRouteData.section, null)
        : configSelectionFromSearch(renderPageId, globalThis.location?.search ?? ""));
    const select = (next: ConfigSelection) => {
      retireCommands();
      selections.update((current) => ({ ...current, [renderPageId]: next }));
      invalidate();
    };
    const { hello } = context.gateway.snapshot;
    return {
      /** Redacted values stay redacted here: configRawForDisplay never resolves them. */
      raw: formMode === "raw" ? configRawForDisplay(state) : state.configRaw,
      originalRaw: state.configRawOriginal,
      valid: state.configValid,
      issues: state.configIssues,
      loading: state.configLoading,
      configLoaded: state.configSnapshot !== null,
      configReadAccess: !hello
        ? ("pending" as const)
        : hasOperatorAdminAccess(hello.auth)
          ? ("available" as const)
          : ("denied" as const),
      configRecoveryError: state.configRecoveryError,
      configRead: currentConfigRead(state)?.completion.promise ?? null,
      onRetryConfig: () => void runtimeConfig.refresh(),
      saving: state.configSaving,
      applying: state.configApplying,
      updating: updates.busy() || context.overlays.snapshot.updateStatusRefreshing,
      connected: state.connected,
      mutationAllowed: runtimeConfig.canSet,
      openFileAllowed: runtimeConfig.canOpenFile,
      schema: schema(),
      schemaLoading: state.configSchemaLoading,
      schemaRead: runtimeConfig.schemaRead,
      onRetrySchema: () => void runtimeConfig.refreshSchema(),
      uiHints: state.configUiHints,
      formMode,
      rawDraftPending,
      viewState: configViewState,
      onViewStateChange: () => invalidate(),
      rawAvailable: Boolean(state.configSnapshot?.config || state.configForm || state.configRaw),
      showModeToggle: renderPageId === "advanced",
      formValue: state.configForm,
      activeSection: renderPageId === "mcp" ? "mcp" : selection.activeSection,
      activeSubsection: renderPageId === "mcp" ? null : selection.activeSubsection,
      onRawChange: editing((next: string) => runtimeConfig.setRaw(next)),
      onFormModeChange: (mode: ConfigFormMode) => {
        if (mode !== (rawDraftPending ? "raw" : formMode)) {
          retireCommands();
        }
        formModes.update((current) => ({ ...current, [renderPageId]: mode }));
        invalidate();
      },
      secretFields: configSecretFields(context),
      onFormPatch: editing((path: ConfigPath, value: unknown) =>
        runtimeConfig.patchForm(path, value),
      ),
      onFormRemove: editing((path: ConfigPath) => runtimeConfig.removeFormValue(path)),
      onSectionChange: (section: string | null) => {
        if (renderPageId === "appearance" && section === "ui") {
          void runtimeConfig.ensureLoaded().catch(() => undefined);
          void runtimeConfig.ensureSchemaLoaded().catch(() => undefined);
        }
        select(normalizeConfigSelection(renderPageId, section, null));
      },
      onSubsectionChange: (section: string | null) =>
        select({
          ...(untracked(selections)[renderPageId] ?? defaultConfigSelection(renderPageId)),
          activeSubsection: section,
        }),
      onSave: () => runtimeConfig.save(),
      onRawDiscard: () => runtimeConfig.discardDraft(),
      onOpenFile: () => runtimeConfig.openFile(),
      /** Resolves when commands started now must no longer report to the page. */
      presentationRetired: () => commandLifetime.promise,
      showAdvancedSettings: settings().showAdvancedSettings === true,
      forceShowAdvanced: renderPageId === "advanced",
      forceAdvancedSection: renderRouteData?.advanced
        ? (renderRouteData.section ?? defaultConfigSelection(renderPageId).activeSection)
        : null,
      themeCatalog: renderPageId === "appearance" ? themeCatalog() : undefined,
      onRetryThemeCatalog: () => context.theme.retryCatalog?.(),
      gatewayUrl: context.gateway.connection.gatewayUrl,
      configPath: state.configSnapshot?.path ?? null,
      navRootLabel: renderPageId === "advanced" ? undefined : titleForRoute(renderPageId),
      showSectionDocs: renderPageId !== "communications",
      showRootTab: !includeSections?.length,
      includeSections,
      excludeSections: renderPageId === "advanced" ? ADVANCED_EXCLUDED_SECTIONS : undefined,
      includeVirtualSections: renderPageId === "appearance" || renderPageId === "notifications",
      settingsLayout: renderPageId === "advanced" ? ("accordion" as const) : undefined,
    };
  };

  const configProps = computed(() => {
    revision();
    return {
      ...editorProps(),
      ...appearanceProps(),
      ...sessionObserverProps(),
      ...notificationProps(),
    };
  });

  function mount() {
    const subscriptions: (() => unknown)[] = [
      context.gateway,
      context.runtimeConfig,
      context.settingsAgentSelection,
      context.agentSelection,
      context.overlays,
      context.theme,
    ].map((source) => source.subscribe(refresh));
    let { location } = context.router.getState();
    subscriptions.push(
      context.router.subscribe(() => {
        const next = context.router.getState().location;
        if (!sameRouteLocation(next, location)) {
          location = next;
          retireCommands();
        }
      }),
    );
    connected = true;
    hiddenSessionCatalogsChanged();
    subscriptions.push(
      listen(window, SIDEBAR_HIDDEN_SESSION_CATALOGS_CHANGED_EVENT, hiddenSessionCatalogsChanged),
      listen(document, "visibilitychange", synchronize),
      listen(window, "focus", synchronize),
      mediaDeviceOwner.observe(context.router),
    );
    return () => subscriptions.forEach((stop) => stop());
  }

  let unmount: (() => void) | undefined;
  effect(() => {
    const next = route();
    untracked(() => {
      updateRoute(next.pageId, next.routeData);
      unmount ??= mount();
    });
  });
  inject(DestroyRef).onDestroy(() => {
    commandLifetime.resolve();
    unmount?.();
    connected = false;
    themeImport.retireImport();
    mediaDeviceOwner.retire();
    countdown.stop();
    abortRequests();
    runtimeConfigSource = null;
    configViewState = createConfigViewState();
  });

  return {
    /** The route after its selection was applied, for children that follow it on their own. */
    admittedRoute,
    configProps,
    /** The draft, or the saved configuration while there is none. */
    configObject,
    nowMs,
    mutationDisabled,
    updateBusy(): boolean {
      revision();
      return updates.busy();
    },
    updates,
  };
}

export type ConfigPageState = ReturnType<typeof createConfigPage>;
export type ConfigPageProps = ReturnType<ConfigPageState["configProps"]>;
