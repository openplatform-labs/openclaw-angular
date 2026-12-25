import type { ApplicationContext } from "@ui/app/context.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginsInspectResult } from "@ui/lib/plugins/index.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, waitForSettled } from "../../agents/state/testing/page-root";
import { createPluginsPage } from "./plugins-page-state";
import { createPluginsView } from "./plugins-view";
import { loadPluginsRouteData } from "./route";
import {
  createClient,
  createContext,
  createGateway,
  createInspectResult,
  createPlugin,
  createPluginsRouteLocation,
  createResult,
} from "./testing/plugin-fixtures";

let closePage = () => {};

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  closePage();
  vi.restoreAllMocks();
});

function openDetail(options: {
  inspection?: Partial<PluginsInspectResult>;
  deny?: string[];
  methods?: string[];
  scopes?: string[];
}) {
  const { client, request } = createClient(async (method) => {
    switch (method) {
      case "plugins.list":
        return createResult(createPlugin({ enabled: true, state: "enabled" }));
      case "plugins.inspect":
        return createInspectResult(options.inspection);
      default:
        return {};
    }
  });
  const source = createGateway(client);
  const known = source.gateway.snapshot.hello?.features?.methods ?? [];
  source.emit(client, true, {
    hello: gatewayHelloForMethods([...known, ...(options.methods ?? [])], options.scopes),
  });
  const context: ApplicationContext = createContext(source.gateway);
  const config = { tools: { deny: options.deny ?? [] } };
  Object.assign(context.runtimeConfig, { canPatch: true });
  Object.assign(context.runtimeConfig.state, {
    configSnapshot: { config, sourceConfig: config, hash: "h" },
  });
  const { page, view } = createRoot((dispose) => {
    closePage = dispose;
    const model = createPluginsPage({ context, element: () => document.createElement("div") });
    return { page: model, view: createPluginsView(model) };
  });
  page.setRoute(
    loadPluginsRouteData(
      context,
      createPluginsRouteLocation("/settings/plugins/workboard"),
      new AbortController().signal,
    ),
    "settings",
  );
  return {
    context,
    page,
    request,
    source,
    view,
    patch: vi.mocked(context.runtimeConfig.patch),
    ready: () => waitForSettled(() => expect(page.read().detail?.inspection).toBeTruthy()),
  };
}

const withTools: Partial<PluginsInspectResult> = {
  declared: { ...createInspectResult().declared, tools: ["board_add", "board_list"] },
};

describe("plugin tools", () => {
  it("adds and removes one block and keeps the other rules", async () => {
    const test = openDetail({ inspection: withTools, deny: ["exec", "board_list"] });
    await test.ready();
    await waitForSettled(() => expect(test.context.runtimeConfig.ensureLoaded).toHaveBeenCalled());
    expect(test.view.tools.rows().map(({ access }) => access?.allowed)).toEqual([true, false]);
    await test.view.tools.allow("board_add", false);
    expect(test.patch.mock.lastCall?.[0]).toMatchObject({
      raw: { tools: { deny: ["exec", "board_list", "board_add"] } },
    });
    await test.view.tools.allow("board_list", true);
    expect(test.patch.mock.lastCall?.[0]).toMatchObject({
      raw: { tools: { deny: ["exec"] } },
      replacePaths: ["tools.deny"],
    });
  });

  it("does not send a change after the permission is gone", async () => {
    const test = openDetail({ inspection: withTools });
    await test.ready();
    await test.view.tools.allow("board_add", false);
    const canDispatch = test.patch.mock.lastCall?.[0].canDispatch;
    expect(canDispatch?.()).toBe(true);
    Object.assign(test.context.runtimeConfig, { canPatch: false });
    expect(canDispatch?.()).toBe(false);
  });

  it("changes no rule without permission or for a tool that a wider rule blocks", async () => {
    const wide = openDetail({ inspection: withTools, deny: ["group:plugins"] });
    await wide.ready();
    expect(await wide.view.tools.allow("board_add", true)).toBe(false);
    expect(wide.patch).not.toHaveBeenCalled();
    closePage();
    const reader = openDetail({ inspection: withTools, scopes: ["operator.read"] });
    await waitForSettled(() => expect(reader.page.read().result).not.toBeNull());
    expect(await reader.view.tools.allow("board_add", false)).toBe(false);
    expect(reader.patch).not.toHaveBeenCalled();
    expect(reader.view.canReadSettings()).toBe(false);
  });
});

describe("plugin accounts", () => {
  const mcpAuth: PluginsInspectResult["mcpAuth"] = [
    { serverName: "open", state: "requires-authorization" },
    { serverName: "done", state: "authorized" },
  ];

  it("offers only the account actions that the gateway allows", async () => {
    const test = openDetail({ inspection: { mcpAuth }, methods: ["mcp.authLogin"] });
    await test.ready();
    expect(test.view.accounts()).toEqual([
      { serverName: "open", connected: false, disabled: false },
      { serverName: "done", connected: true, disabled: true },
    ]);
    test.view.toggleAccount("done");
    expect(test.request.mock.calls.some(([method]) => method === "mcp.authLogout")).toBe(false);
  });

  it("offers the provider sign-in for an enabled plugin that has one", async () => {
    const without = openDetail({ methods: ["models.authLogin"] });
    await without.ready();
    expect(without.view.connectProvider()).toBeNull();
    closePage();
    const test = openDetail({
      inspection: { providerSignIn: true },
      methods: ["models.authLogin"],
    });
    await test.ready();
    test.view.connectProvider()?.();
    expect(test.context.navigate).toHaveBeenCalledWith("model-providers", {
      search: "?connect=1&plugin=workboard",
    });
  });
});

describe("navigation", () => {
  it("returns from the settings to the plugin and then to the list", async () => {
    const test = openDetail({});
    await test.ready();
    test.view.selectDetailTab("configuration");
    expect(test.page.read().installedDetailTab).toBe("configuration");
    test.view.back();
    expect(test.page.read().installedDetailTab).toBe("readme");
    test.view.back();
    expect(test.page.read().detail).toBeNull();
    expect(test.context.navigate).toHaveBeenLastCalledWith("plugin-settings", {
      pathname: "/settings/plugins",
    });
  });

  it("repeats a write only after a failed write", () => {
    const test = openDetail({});
    test.view.retryConfig();
    expect(test.context.runtimeConfig.refreshSchema).toHaveBeenCalledOnce();
    expect(test.context.runtimeConfig.retry).not.toHaveBeenCalled();
    test.view.retryConfig("write");
    expect(test.context.runtimeConfig.retry).toHaveBeenCalledOnce();
  });

  it("pauses installations while an update runs", () => {
    const test = openDetail({});
    Object.assign(test.context.overlays.snapshot, { updateRunning: true });
    test.page.setState({});
    expect(test.view.installPaused()).toBe(true);
    expect(test.view.installTitle()).toBeTruthy();
  });
});
