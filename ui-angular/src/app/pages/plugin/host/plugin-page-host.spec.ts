import { CONTROL_UI_PLUGIN_AUTH_GRANT_TTL_MS } from "@openclaw-src/gateway/control-ui-plugin-frame-contract.ts";
import type { ControlUiView } from "@openclaw-src/plugin-sdk/control-ui.ts";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ApplicationConfigCapability } from "@ui/app/config.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { flush, waitFor } from "../../../chat/tools/cards/testing/settle";
import {
  answerProbes,
  type ApplicationConfig,
  createPage,
  createPublisher,
  pageRegistration,
  pluginConfig,
} from "./testing/plugin-page";

/** From ui/src/pages/plugin/plugin-page.test.tsx. The Logbook has its tests in its folder. */
beforeEach(() => vi.stubGlobal("isSecureContext", true));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function settle() {
  flush();
  await Promise.resolve();
  flush();
}

type Refresh = ApplicationConfigCapability["refresh"];

function createExternalPluginPage(
  refresh: Refresh = vi.fn(async () => pluginConfig()),
  requiresGatewayAuth = true,
  path = "/plugins/external/panel",
) {
  const tab = {
    pluginId: "external-plugin",
    id: "panel",
    label: "External panel",
    path,
    requiresGatewayAuth,
  };
  const page = createPage(
    [tab],
    null,
    () => ({ config: { current: pluginConfig([]), refresh } }) as unknown as ApplicationContext,
  );
  return { ...page, tab };
}

function createHungRenewal() {
  let activeRefreshes = 0;
  let maxActiveRefreshes = 0;
  const refresh = vi
    .fn<Refresh>((options) => {
      const pending = createDeferred<ApplicationConfig | null>();
      activeRefreshes += 1;
      maxActiveRefreshes = Math.max(maxActiveRefreshes, activeRefreshes);
      options?.signal?.addEventListener(
        "abort",
        () => {
          activeRefreshes -= 1;
          pending.resolve(null);
        },
        { once: true },
      );
      return pending.promise;
    })
    .mockResolvedValueOnce(pluginConfig());
  return { refresh, maxActiveRefreshes: () => maxActiveRefreshes };
}

type Diagnostic = { pluginId: string; message: string; code?: string };

function createPlugins(initial: { loading?: string[]; errors?: Diagnostic[] } = {}) {
  const { subscribe, publish } = createPublisher();
  const loading = new Set(initial.loading);
  const pages = new Map<string, unknown>();
  const plugins = {
    errors: initial.errors ?? [],
    registrations: (kind: string) => (kind === "pages" ? [...pages.values()] : []),
    isLoading: (pluginId: string) => loading.has(pluginId),
    reportError: vi.fn(),
    subscribe,
  };
  return {
    plugins,
    loading,
    publish,
    register(key: string, mount: ControlUiView<unknown>) {
      pages.set(key, pageRegistration(key, mount));
      publish();
    },
    withdraw(key: string) {
      pages.delete(key);
      publish();
    },
  };
}

const withPlugins = (plugins: unknown) => () => ({ plugins }) as unknown as ApplicationContext;

describe("a tab without a web page", () => {
  it("explains the configured opt-out without mistaking a failure for it", async () => {
    const pluginId = "custom-review";
    const message = "Custom plugin UI is off";
    const { plugins, loading, publish } = createPlugins({
      loading: [pluginId, "other-review"],
      errors: [{ pluginId, message, code: "custom-plugin-ui-disabled" }],
    });
    const { text, waiting, set } = createPage([], null, withPlugins(plugins));
    set({ pluginId, tabId: "notes" });
    expect(waiting()).toBe(true);
    loading.clear();
    publish();
    expect(waiting()).toBe(false);
    expect(text()).toContain("Custom plugin UI is off");
    expect(text()).toContain("Disabled by the Gateway configuration");
    plugins.errors = [{ pluginId, message }];
    publish();
    expect(text()).toContain("Plugin panel unavailable");
    expect(text()).toContain(message);
    expect(text()).not.toContain("Disabled by the Gateway configuration");
    set({ pluginId: "other-review", tabId: "details" });
    expect(text()).toContain("Plugin panel unavailable");
    expect(text()).not.toContain(message);
  });

  it("mounts the view that the plugin registers, passes on the parameters and ends it", async () => {
    const { plugins, register, withdraw } = createPlugins({ loading: ["notes"] });
    const { page, waiting, text, set } = createPage([], null, withPlugins(plugins));
    set({ pluginId: "notes", tabId: "board", params: { card: "one" } });
    expect(waiting()).toBe(true);
    const seen: unknown[] = [];
    const dispose = vi.fn();
    register("notes/board", (container, context) => {
      seen.push(context.props);
      container.textContent = "The notes";
      return { update: (next) => seen.push(next.props), dispose };
    });
    await waitFor(() => expect(text()).toContain("The notes"));
    expect(waiting()).toBe(false);
    set({ params: { card: "two" } });
    await waitFor(() => expect(seen).toEqual([{ card: "one" }, { card: "two" }]));
    expect(dispose).not.toHaveBeenCalled();
    withdraw("notes/board");
    await waitFor(() => expect(page.querySelector("openclaw-plugin-view")).toBeNull());
    expect(dispose).toHaveBeenCalledOnce();
  });

  it("prefers the registered view to the web page of the same tab", async () => {
    const { plugins, register } = createPlugins();
    const tab = { pluginId: "notes", id: "board", label: "Notes", path: "/plugins/notes/" };
    const { frame, text } = createPage([tab], null, withPlugins(plugins));
    expect(frame()).not.toBeNull();
    register("notes/board", (container) => {
      container.textContent = "The notes";
    });
    await waitFor(() => expect(text()).toContain("The notes"));
    expect(frame()).toBeNull();
  });
});

describe("the web page of a plugin", () => {
  it("refreshes parent auth before mounting an external plugin frame", async () => {
    const pendingRefresh = createDeferred<ApplicationConfig | null>();
    const pendingProbe = createDeferred<boolean>();
    const probes = answerProbes();
    probes.results.push(pendingProbe.promise);
    const { frame, waiting } = createExternalPluginPage(vi.fn(() => pendingRefresh.promise));
    await settle();
    expect(frame()).toBeNull();
    expect(waiting()).toBe(true);
    pendingRefresh.resolve(pluginConfig());
    await waitFor(() => expect(probes.calls).toEqual(["/plugins/external/panel"]));
    expect(frame()).toBeNull();
    pendingProbe.resolve(true);
    await waitFor(() => expect(frame()?.getAttribute("src")).toBe("/plugins/external/panel"));
    expect(waiting()).toBe(false);
    expect(frame()?.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame()?.title).toBe("External panel");
  });

  it("uses the development transport for a plugin frame and its auth probe", async () => {
    const basePath = "/openclaw";
    const gatewayUrl = `ws://gateway.example${basePath}`;
    const proxyPath = `/__openclaw_dev_gateway__/${encodeURIComponent(gatewayUrl)}`;
    vi.stubGlobal("OPENCLAW_UI_DEV_GATEWAY", { gatewayUrl, proxyPath });
    const probes = answerProbes();
    const path = `${basePath}/plugins/external/panel?view=activity#settings`;
    const refresh = vi.fn(async () =>
      pluginConfig([
        {
          pluginId: "external-plugin",
          path: `${proxyPath}${basePath}/plugins/external`,
          match: "prefix",
        },
      ]),
    );
    const { frame } = createExternalPluginPage(refresh, true, path);
    await waitFor(() => expect(frame()?.getAttribute("src")).toBe(`${proxyPath}${path}`));
    expect(probes.calls).toEqual([`${proxyPath}${path}`]);
  });

  it.each(["cookie", "grant", "insecure"] as const)(
    "refuses an external frame without %s",
    async (reason) => {
      vi.useFakeTimers();
      vi.stubGlobal("isSecureContext", reason !== "insecure");
      const probes = answerProbes();
      probes.results.push(Promise.resolve(false));
      const refresh = vi.fn(async () => pluginConfig(reason === "grant" ? [] : undefined));
      const { text, frame } = createExternalPluginPage(refresh);
      await settle();
      await vi.advanceTimersByTimeAsync(5_000);
      await settle();
      expect(text()).toContain(
        reason === "insecure" ? "This plugin needs a secure page" : "Plugin panel unavailable",
      );
      if (reason === "insecure") {
        expect(text()).toContain("this Gateway’s loopback address (localhost).");
      }
      expect(frame()).toBeNull();
      expect(refresh).toHaveBeenCalledTimes(reason === "insecure" ? 0 : 1);
      expect(probes.calls).toEqual(reason === "cookie" ? ["/plugins/external/panel"] : []);
    },
  );

  it("renews external plugin auth before the route-bound grant expires", async () => {
    vi.useFakeTimers();
    answerProbes();
    const refresh = vi.fn(async () => pluginConfig());
    const { frame, unmount } = createExternalPluginPage(refresh);
    await vi.advanceTimersByTimeAsync(0);
    flush();
    expect(refresh).toHaveBeenCalledOnce();
    const mounted = frame();
    expect(mounted).not.toBeNull();
    await vi.advanceTimersByTimeAsync(CONTROL_UI_PLUGIN_AUTH_GRANT_TTL_MS / 2);
    flush();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(frame()).toBe(mounted);
    unmount();
    await vi.advanceTimersByTimeAsync(CONTROL_UI_PLUGIN_AUTH_GRANT_TTL_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it.each(["expiry", "resume"] as const)("serially replaces a hung renewal on %s", async (mode) => {
    vi.useFakeTimers({ now: 0 });
    answerProbes();
    const { refresh, maxActiveRefreshes } = createHungRenewal();
    const { frame } = createExternalPluginPage(refresh);
    await vi.advanceTimersByTimeAsync(0);
    flush();
    expect(frame()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(CONTROL_UI_PLUGIN_AUTH_GRANT_TTL_MS / 2);
    flush();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(frame()).not.toBeNull();
    if (mode === "resume") {
      vi.setSystemTime(new Date(CONTROL_UI_PLUGIN_AUTH_GRANT_TTL_MS));
      document.dispatchEvent(new Event("visibilitychange"));
      await settle();
      expect(refresh).toHaveBeenCalledTimes(3);
    } else {
      await vi.advanceTimersByTimeAsync(CONTROL_UI_PLUGIN_AUTH_GRANT_TTL_MS / 2);
      flush();
      expect(refresh.mock.calls.length).toBeGreaterThan(2);
    }
    expect(frame()).toBeNull();
    expect(maxActiveRefreshes()).toBe(1);
  });

  it("explains a frame that a remote-access loader cannot carry", async () => {
    const root = document.documentElement;
    root.setAttribute("data-openclaw-id-enabled", "true");
    root.setAttribute("data-openclaw-control-ui-base-path", "");
    onTestFinished(() => {
      root.removeAttribute("data-openclaw-id-enabled");
      root.removeAttribute("data-openclaw-control-ui-base-path");
    });
    vi.stubGlobal("__openclawTransport", { createWebSocket: () => undefined });
    const probes = answerProbes();
    const refresh = vi.fn(async () => pluginConfig());
    const { text, frame } = createExternalPluginPage(refresh);
    await settle();
    expect(text()).toContain("Not available over remote access");
    expect(text()).not.toContain("Plugin panel unavailable");
    expect(frame()).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
    expect(probes.calls).toEqual([]);
  });

  it("shows no address that is not a web page", async () => {
    const { text, frame } = createExternalPluginPage(undefined, false, "javascript:alert(1)");
    await settle();
    expect(frame()).toBeNull();
    expect(text()).toContain("Plugin panel unavailable");
  });

  it("takes a new frame for another address, and only renames it for another label", async () => {
    const { tab, frame, notify } = createExternalPluginPage(undefined, false);
    const first = frame();
    tab.label = "Renamed panel";
    notify();
    expect(frame()).toBe(first);
    expect(first?.title).toBe("Renamed panel");
    tab.path = "/plugins/external/other";
    notify();
    expect(frame()).not.toBe(first);
    expect(frame()?.getAttribute("src")).toBe("/plugins/external/other");
    expect(first?.isConnected).toBe(false);
  });
});
