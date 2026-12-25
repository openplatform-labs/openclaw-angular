import { createRouter } from "@openclaw/uirouter";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { createChangeListeners } from "@openclaw-src/shared/listeners.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createApplicationTheme } from "@ui/app/bootstrap-theme.ts";
import { changedServerUiPrefs } from "@ui/app/server-prefs-intent.ts";
import { refreshProfileAppearancePrefs } from "@ui/app/server-prefs-reconcile.ts";
import { resetServerUiPrefsSync } from "@ui/app/server-prefs.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import { configSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { createGatewayHarness } from "@ui/lib/config/config-test-harness.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { memorySettingsSchema } from "@ui/pages/config/memory-schema.ts";
import { configRouteData } from "@ui/pages/config/route-data.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import {
  createImportedCustomThemeFixture,
  createTweakcnThemePayload,
} from "@ui/test-helpers/custom-theme.ts";
import { mockDocumentVisibility } from "@ui/test-helpers/mock-cleanup.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  completeConfigContext,
  loadedConfigContext,
  mountConfigPage,
  publishConfigSource,
  type PartialContext,
} from "./testing/config-page-fixture";

const auth = (scopes = ["operator.admin"]) => ({ role: "operator", scopes });
const connectedGateway = (methods: string[]) => ({
  snapshot: { client: {}, phase: "connected", hello: { auth: auth(), features: { methods } } },
});

function mediaDevices() {
  const enumerateDevices = vi.fn().mockResolvedValue([]);
  const stop = vi.fn();
  const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
  const devices = Object.assign(new EventTarget(), { enumerateDevices, getUserMedia });
  vi.stubGlobal("navigator", { mediaDevices: devices });
  return { devices, enumerateDevices, getUserMedia, stop };
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  vi.stubGlobal("localStorage", createStorageMock());
  resetServerUiPrefsSync();
});

afterEach(() => {
  resetServerUiPrefsSync();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("config page owners", () => {
  it("refreshes notification presentation from in-place owner publications", () => {
    const snapshot = { permission: "granted", test: { state: "sent" } };
    const notifications = createChangeListeners();
    const { props } = mountConfigPage(
      { nativeNotifications: { snapshot, subscribe: notifications.subscribe } },
      { pageId: "notifications" },
    );
    expect(props().nativeNotifications?.test?.state).toBe("sent");

    snapshot.test = { state: "pending" };
    notifications.publish();
    flush();
    expect(props().nativeNotifications?.test?.state).toBe("pending");
  });

  it("follows Web Push publications and dispatches commands", () => {
    const snapshot = { supported: true, subscription: "unknown", loading: false };
    const run = vi.fn();
    const webPush = { snapshot, run };
    const { props } = mountConfigPage(
      { webPush, runtimeConfig: { state: { connected: true } } },
      { pageId: "notifications" },
    );
    expect(props().webPush).toMatchObject({ subscription: "unknown", loading: false });

    Object.assign(snapshot, { subscription: "registered", loading: true });
    publishConfigSource(webPush);
    expect(props().webPush).toMatchObject({ subscription: "registered", loading: true });
    void props().onWebPushUnsubscribe();
    expect(run).toHaveBeenCalledExactlyOnceWith({ kind: "disable" });
  });

  it.each([
    ["read-only operator", ["operator.read"], true],
    ["config.set absent", ["operator.admin"], false],
  ] as const)("locks server-backed controls for %s", (_name, scopes, canSet) => {
    const { state } = mountConfigPage({
      runtimeConfig: { canSet, state: { connected: true } },
      gateway: { snapshot: { hello: { auth: auth([...scopes]) } } },
      overlays: { snapshot: { updateRunning: false, updateReconciliationPending: false } },
    });
    expect(state.mutationDisabled()).toBe(true);
  });

  it("allows server-backed controls for an administrator, except during an update", () => {
    const overlays = { snapshot: { updateRunning: false, updateReconciliationPending: false } };
    const { state } = mountConfigPage({
      runtimeConfig: { canSet: true, state: { connected: true } },
      gateway: { snapshot: { hello: { auth: auth() } } },
      overlays,
    });
    expect(state.mutationDisabled()).toBe(false);
    overlays.snapshot.updateRunning = true;
    publishConfigSource(overlays);
    expect(state.mutationDisabled()).toBe(true);
    expect(state.updateBusy()).toBe(true);
  });

  it("retires command presentation synchronously when the router changes location", async () => {
    const context = loadedConfigContext();
    const router = createRouter({
      routes: [{ id: "destination", path: "/destination", component: () => ({}) }],
    });
    Object.assign(context, { router });
    const { props } = mountConfigPage(context);
    const original = props().presentationRetired();
    const navigation = router.navigate("destination", context);
    await original;
    expect(props().presentationRetired()).not.toBe(original);
    await navigation;
    router.stop();
  });
});

describe("appearance preferences", () => {
  async function loadProfile(configObject: object, entries: Record<string, string>) {
    const scope = "ws://profile.test";
    const profileId = "profile-owner";
    // SAFETY: only request() of this client is used.
    const client = {
      request: vi.fn(async () => ({ status: "ok", entries })),
    } as unknown as GatewayBrowserClient;
    const context = completeConfigContext({
      gateway: {
        connection: { gatewayUrl: scope },
        snapshot: { selfUser: { id: profileId }, hello: { auth: auth(["operator.write"]) } },
      },
      runtimeConfig: {
        state: { connected: true, configSnapshot: { config: configObject } },
        canPatch: false,
      },
    });
    const theme = createApplicationTheme(loadSettings(scope), context.gateway);
    Object.assign(context, { theme });
    onTestFinished(() => theme.dispose());
    await refreshProfileAppearancePrefs({
      configObject,
      scope,
      profileId,
      onApplied: vi.fn(),
      client,
    });
    const previous = loadSettings();
    return { context, previous, props: mountConfigPage(context).props };
  }

  it("restores the gateway default while queuing deletion of the profile override", async () => {
    const { context, props, previous } = await loadProfile(
      { ui: { prefs: { theme: "dash" } } },
      { "ui.theme": "knot" },
    );
    props().setTheme("dash");
    expect(loadSettings().theme).toBe("dash");
    expect(context.theme.settings.theme).toBe("dash");
    expect(changedServerUiPrefs(previous, loadSettings())).toEqual({
      theme: null,
      accent: "theme",
      fontUi: null,
      fontChat: null,
    });
  });

  it("resets the fontUi profile override when its picker sentinel is selected", async () => {
    const { context, props, previous } = await loadProfile({}, { "ui.fontUi": "lora" });
    props().setFontUi(undefined);
    expect(loadSettings().fontUi).toBeUndefined();
    expect(context.theme.settings.fontUi).toBeUndefined();
    expect(changedServerUiPrefs(previous, loadSettings())).toEqual({ fontUi: null });
  });

  it.each([
    ["microphone", "reentry"],
    ["microphone", "reentry with gesture"],
    ["microphone", "passive failure"],
    ["microphone", "permission failure"],
    ["camera", "reentry with gesture"],
  ] as const)("%s permission lifetime: %s", async (kind, scenario) => {
    const initial = Promise.withResolvers<MediaDeviceInfo[]>();
    const { enumerateDevices, stop, getUserMedia, devices } = mediaDevices();
    const page = mountConfigPage({}, { pageId: "appearance" });
    const { props } = page;
    await Promise.all([props().microphone.discovery, props().camera.discovery]);
    flush();
    enumerateDevices.mockReset().mockResolvedValue([]);
    const startsWithPermission = scenario === "permission failure";
    if (!startsWithPermission && kind === "camera") {
      enumerateDevices.mockResolvedValueOnce([]);
    }
    enumerateDevices.mockReturnValueOnce(initial.promise);
    if (!startsWithPermission && kind === "microphone") {
      enumerateDevices.mockResolvedValueOnce([]);
    }
    const refresh = () =>
      kind === "microphone" ? props().onMicrophoneRefresh() : props().onCameraRefresh();
    if (!startsWithPermission) {
      devices.dispatchEvent(new Event("devicechange"));
    }
    refresh();
    flush();
    expect(enumerateDevices).toHaveBeenCalledTimes(startsWithPermission ? 1 : 2);
    expect(getUserMedia).not.toHaveBeenCalled();

    if (scenario.startsWith("reentry")) {
      page.update({ pageId: "advanced" });
      page.update({ pageId: "appearance" });
      if (scenario === "reentry with gesture") {
        refresh();
      }
    }
    if (scenario === "passive failure" || scenario === "permission failure") {
      initial.reject(new DOMException("Synthetic inactive enumeration", "InvalidStateError"));
    } else {
      initial.resolve([]);
    }
    await props()[kind].discovery;
    flush();
    const permits = scenario === "reentry with gesture" || scenario === "passive failure";
    expect(getUserMedia).toHaveBeenCalledTimes(permits ? 1 : 0);
    expect(stop).toHaveBeenCalledTimes(permits ? 1 : 0);
    if (scenario === "permission failure") {
      expect(enumerateDevices).toHaveBeenCalledOnce();
      await expect(props()[kind].discovery).resolves.toBeTruthy();
    }
  });
});

describe("theme import", () => {
  function startImport() {
    patchSettings({ theme: "claw", customTheme: undefined });
    const response = Promise.withResolvers<Response>();
    const fetchTheme = vi.fn(() => response.promise);
    vi.stubGlobal("fetch", fetchTheme);
    const page = mountConfigPage(
      {
        gateway: {
          connection: { gatewayUrl: "ws://gateway.test" },
          snapshot: { phase: "connected", selfUser: null },
        },
        runtimeConfig: {
          state: {
            configAutoSaveStatus: "idle",
            configSnapshot: { config: {}, valid: true, issues: [] },
            connected: true,
          },
          patchForm: vi.fn(),
        },
        theme: { recordServerSelection: vi.fn(), refresh: vi.fn() },
      },
      { pageId: "appearance" },
    );
    page.props().onCustomThemeImportUrlChange("https://tweakcn.com/themes/first-theme");
    const completion = page.props().onImportCustomTheme();
    return {
      ...page,
      fetchTheme,
      async finish(this: void) {
        response.resolve(Response.json(createTweakcnThemePayload()));
        await completion;
        flush();
      },
    };
  }
  const imported = () => loadSettings().customTheme;

  it("applies an imported theme", async () => {
    const { props, finish } = startImport();
    await finish();
    expect(props().customThemeImportMessage).toMatchObject({ kind: "success" });
    expect(props().customThemeImportUrl).toBe("");
    expect(imported()?.themeId).toBe("first-theme");
    expect(loadSettings().theme).toBe("custom");
  });

  it.each(["navigation", "Gateway scope", "dispose"])(
    "retires an import on %s change",
    async (change) => {
      const page = startImport();
      if (change === "navigation") {
        page.update({ pageId: "security" });
      } else if (change === "dispose") {
        page.dispose();
      } else {
        const { gateway } = page.context;
        gateway.connection.gatewayUrl = "ws://gateway-b.test";
        Object.assign(gateway.snapshot, { phase: "connecting" });
        publishConfigSource(gateway);
      }
      await page.finish();
      expect(imported()).toBeUndefined();
      expect(loadSettings().theme).toBe("claw");
    },
  );

  it("retires a pending import when a full-config edit begins", async () => {
    const { props, finish } = startImport();
    props().onFormPatch(["gateway", "port"], 18800);
    await finish();
    expect(imported()).toBeUndefined();
    expect(props().customThemeImportMessage).toEqual({
      kind: "error",
      text: "You have unsaved changes",
    });
  });

  it("keeps a removed theme removed when a replacement arrives late", async () => {
    const { props, finish } = startImport();
    patchSettings({ theme: "custom", customTheme: createImportedCustomThemeFixture() });
    void props().onClearCustomTheme();
    flush();
    await waitForSettled(() =>
      expect(props().customThemeImportMessage).toMatchObject({ kind: "success" }),
    );
    await finish();
    expect(imported()).toBeUndefined();
    expect(loadSettings().theme).toBe("claw");
  });
});

describe("configuration source", () => {
  function runtimeConfigFixture() {
    const state = {
      configSnapshot: null,
      configLoading: false,
      configSchema: null,
      configSchemaLoading: false,
    };
    return {
      state,
      ensureLoaded: vi.fn(async () => {
        state.configLoading = true;
        await Promise.resolve();
        Object.assign(state, { configLoading: false, configSnapshot: { config: {} } });
      }),
      ensureSchemaLoaded: vi.fn(async () => {
        Object.assign(state, { configSchema: {} });
      }),
    };
  }

  it("loads Updates without requesting the admin-only config schema", async () => {
    const runtimeConfig = runtimeConfigFixture();
    mountConfigPage({ runtimeConfig }, { pageId: "updates" });
    await Promise.resolve();
    await Promise.resolve();
    expect(runtimeConfig.ensureLoaded).toHaveBeenCalledOnce();
    expect(runtimeConfig.ensureSchemaLoaded).not.toHaveBeenCalled();
  });

  it("loads replacement sources and clears sensitive reveal state", async () => {
    const first = runtimeConfigFixture();
    const second = runtimeConfigFixture();
    const { context, props } = mountConfigPage({ runtimeConfig: first });
    await waitForSettled(() => expect(first.ensureSchemaLoaded).toHaveBeenCalledOnce());
    const { viewState } = props();
    Object.assign(viewState, { rawRevealed: true, envRevealed: true });
    viewState.revealedSensitivePaths.add("gateway.auth.token");
    props().onViewStateChange();
    flush();

    completeConfigContext(Object.assign(context, { runtimeConfig: second }));
    publishConfigSource(context.gateway);
    await waitForSettled(() => expect(second.ensureSchemaLoaded).toHaveBeenCalledOnce());
    for (const source of [first, second]) {
      expect(source.ensureLoaded).toHaveBeenCalledOnce();
      expect(source.ensureSchemaLoaded).toHaveBeenCalledOnce();
    }
    expect(props().viewState).toMatchObject({ rawRevealed: false, envRevealed: false });
    expect(props().viewState.revealedSensitivePaths.size).toBe(0);
  });

  it("clears sensitive reveal state when the connection changes", () => {
    const context = loadedConfigContext();
    const { props } = mountConfigPage(context);
    props().viewState.rawRevealed = true;
    Object.assign(context.gateway.snapshot, { phase: "connected", client: {} });
    publishConfigSource(context.gateway);
    expect(props().viewState.rawRevealed).toBe(false);
  });

  it("preserves the remaining fallbacks when the utility model changes", async () => {
    let current = {
      agents: {
        defaults: {
          utilityModel: {
            primary: "fixture/utility",
            fallbacks: ["fixture/backup", "fixture/last"],
          },
        },
      },
    };
    const saved = {
      agents: {
        defaults: { utilityModel: { primary: "fixture/backup", fallbacks: ["fixture/last"] } },
      },
    };
    let hash = "initial";
    const submissions: unknown[] = [];
    const client = createTestGatewayClient(async (method, params) => {
      if (method === "config.schema") {
        return { schema: { type: "object", properties: {} }, uiHints: {} };
      }
      if (method === "config.patch") {
        if (!isRecord(params) || typeof params["raw"] !== "string") {
          throw new Error("Expected config.patch raw JSON");
        }
        submissions.push({
          raw: JSON.parse(params["raw"]),
          replacePaths: params["replacePaths"],
          baseHash: params["baseHash"],
        });
        current = saved;
        hash = "saved";
      }
      return configSnapshot(current, hash, JSON.stringify(current));
    });
    const { gateway } = createGatewayHarness(client);
    const runtimeConfig = createRuntimeConfigCapability(gateway);
    onTestFinished(() => runtimeConfig.dispose());
    await runtimeConfig.ensureLoaded();
    await runtimeConfig.ensureSchemaLoaded();
    const { props } = mountConfigPage({ gateway, runtimeConfig });
    expect(props().sessionObserverUtilityModel).toBe("fixture/utility");
    await props().setSessionObserverUtilityModel({ kind: "model", model: "fixture/backup" });
    await waitForSettled(() => expect(props().sessionObserverUtilityModel).toBe("fixture/backup"));
    expect(submissions).toEqual([
      {
        raw: saved,
        replacePaths: ["agents.defaults.utilityModel.fallbacks"],
        baseHash: "initial",
      },
    ]);
  });
});

describe("route", () => {
  it.each([
    { search: "", activeSection: "__appearance__" },
    { search: "?section=ui", activeSection: "ui" },
  ])("knows the initial Appearance selection $activeSection before any effect", (entry) => {
    const { props } = mountConfigPage(loadedConfigContext(), {
      pageId: "appearance",
      routeData: configRouteData({
        pathname: "/settings/appearance",
        search: entry.search,
        hash: "",
      }),
    });
    expect(props()).toMatchObject({
      activeSection: entry.activeSection,
      includeSections: ["__appearance__", "ui"],
      showModeToggle: false,
    });
  });

  function memoryPage(path: string, members: PartialContext = {}) {
    const [pathname = "", search = ""] = path.split("?");
    const selection = {
      state: { selectedId: "main" },
      intentRevision: 0,
      set: vi.fn((agentId: string) => {
        selection.state = { selectedId: agentId };
        selection.intentRevision += 1;
      }),
    };
    const replace = vi.fn();
    const routeData = (revision = selection.intentRevision) => ({
      ...configRouteData({ pathname, search: search && `?${search}`, hash: "" }),
      // SAFETY: only identity and revision of the owner are compared.
      agentSelectionIntent: { owner: selection as never, revision },
    });
    const context = loadedConfigContext({
      settingsAgentSelection: selection,
      replace,
      ...members,
    });
    return { context, selection, replace, routeData };
  }

  it.each(["", "/ui"])("redirects saved Dreams links to Memory under %s", (basePath) => {
    const { context, replace, routeData } = memoryPage(
      `${basePath}/settings/memory/dreams?agent=research`,
      { basePath },
    );
    mountConfigPage(context, { pageId: "memory", routeData: routeData() });
    expect(replace).toHaveBeenCalledExactlyOnceWith("memory", {
      pathname: `${basePath}/settings/memory`,
      search: "?agent=research",
      hash: "",
    });
  });

  it("normalizes a legacy Memory URL again after leaving and reentering Settings", () => {
    const { context, replace, routeData } = memoryPage("/settings/memory?tab=search");
    const page = mountConfigPage(context, { pageId: "memory", routeData: routeData() });
    const destination = { pathname: "/settings/memory/settings", search: "", hash: "" };
    expect(replace).toHaveBeenCalledExactlyOnceWith("memory", destination);
    page.update({ pageId: "advanced", routeData: null });
    page.update({ pageId: "memory", routeData: routeData() });
    expect(replace).toHaveBeenCalledTimes(2);
    expect(replace).toHaveBeenLastCalledWith("memory", destination);
  });

  it("applies the agent of the address unless a newer choice superseded it", () => {
    const superseded = memoryPage("/settings/memory?agent=research");
    const before = superseded.routeData();
    superseded.selection.set("main");
    mountConfigPage(superseded.context, { pageId: "memory", routeData: before });
    expect(superseded.selection.state.selectedId).toBe("main");

    const applied = memoryPage("/settings/memory?agent=research");
    const page = mountConfigPage(applied.context, {
      pageId: "memory",
      routeData: applied.routeData(),
    });
    expect(applied.selection.state.selectedId).toBe("research");
    applied.selection.set("main");
    // A new click on the same link brings the current revision.
    page.update({ routeData: applied.routeData() });
    expect(applied.selection.state.selectedId).toBe("research");
  });

  it("scopes the Memory editor to its own settings", () => {
    const schema = {
      type: "object",
      properties: {
        memory: { type: "object", properties: { backend: { type: "string" } } },
        logging: { type: "object", properties: { level: { type: "string" } } },
      },
    };
    const context = loadedConfigContext();
    Object.assign(context.runtimeConfig.state, { configSchema: schema });
    const { view } = mountConfigPage(context, { pageId: "memory" });
    expect(view.header()).toBeNull();
    expect(view.kind()).toBe("memory");
    expect(view.editor().schema).toEqual(memorySettingsSchema(schema));
    expect(view.editor()).toMatchObject({ activeSection: "memory", showModeToggle: false });
  });
});

describe("updates", () => {
  function updateReads() {
    const first = Promise.withResolvers<boolean>();
    const second = Promise.withResolvers<boolean>();
    const refreshUpdateStatus = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const page = mountConfigPage(
      {
        gateway: connectedGateway(["update.status", "update.run"]),
        overlays: { refreshUpdateStatus, snapshot: {} },
      },
      { pageId: "updates" },
    );
    return { page, first, second, refreshUpdateStatus };
  }

  it("reads the update status once per visit and hands over to a manual read", async () => {
    const { page, first, second, refreshUpdateStatus } = updateReads();
    const { updates } = page.state;
    expect(updates.read()).toBe(first.promise);
    publishConfigSource(page.context.gateway);
    publishConfigSource(page.context.overlays);
    expect(refreshUpdateStatus).toHaveBeenCalledOnce();

    first.reject(new Error("Synthetic status read failed"));
    await expect(updates.read()).rejects.toThrow("Synthetic status read failed");
    const manual = updates.refresh();
    expect(updates.read()).toBeNull();
    second.resolve(true);
    await expect(manual).resolves.toBe(true);
    expect(refreshUpdateStatus).toHaveBeenCalledTimes(2);
  });

  it("reads again when the page is left and entered again", () => {
    const { page, second, refreshUpdateStatus } = updateReads();
    page.update({ pageId: "advanced" });
    expect(page.state.updates.read()).toBeNull();
    page.update({ pageId: "updates" });
    expect(refreshUpdateStatus).toHaveBeenCalledTimes(2);
    expect(page.state.updates.read()).toBe(second.promise);
  });

  it.each(["countdown", "waiting-for-idle"])(
    "parks the %s clock while hidden and catches up when visible",
    (state) => {
      vi.useFakeTimers({ now: 1_000, toFake: ["Date", "setInterval", "clearInterval"] });
      const show = mockDocumentVisibility();
      const page = mountConfigPage(
        {
          gateway: connectedGateway([]),
          overlays: { snapshot: { updateSchedule: { campaign: { state } } } },
        },
        { pageId: "updates" },
      );
      const { nowMs } = page.state;
      expect(nowMs()).toBe(1_000);
      vi.advanceTimersByTime(1_000);
      expect(nowMs()).toBe(2_000);
      expect(vi.getTimerCount()).toBe(1);

      show("hidden");
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(10_000);
      show("visible");
      expect(nowMs()).toBe(12_000);
      expect(vi.getTimerCount()).toBe(1);
      publishConfigSource(page.context.overlays);
      expect(vi.getTimerCount()).toBe(1);
      page.update({ pageId: "advanced" });
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
