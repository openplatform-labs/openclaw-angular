import { signal } from "@angular/core";
import { currentThemeBranding, setCurrentThemeBranding } from "@ui/app/theme-branding.ts";
import { i18n } from "@ui/i18n/index.ts";
import { configSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { createGatewayHarness } from "@ui/lib/config/config-test-harness.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createRoot, flush, waitForSettled } from "../../agents/state/testing/page-root";
import { createSettingsSidebar, type SettingsSidebarInput } from "./settings-sidebar-state";
import { completeConfigContext, type PartialContext } from "./testing/config-page-fixture";

function mount(members: PartialContext = {}, overrides: Partial<SettingsSidebarInput> = {}) {
  const input = signal<SettingsSidebarInput>({
    activeRouteId: "appearance",
    location: { pathname: "/settings/appearance", search: "", hash: "" },
    canAdmin: true,
    pluginTabs: [],
    activePluginTab: null,
    query: "",
    ...overrides,
  });
  const navigate = vi.fn();
  const sidebar = createRoot((dispose) => {
    onTestFinished(dispose);
    return createSettingsSidebar(completeConfigContext(members), input, {
      navigate,
      setQuery: (query) => input.update((current) => ({ ...current, query })),
    });
  });
  flush();
  const links = () => sidebar.groups().flatMap((group) => group.links);
  return {
    sidebar,
    navigate,
    links,
    link: (label: string) => links().find((link) => link.label === label),
    status: () => sidebar.searchStatus().kind,
  };
}

function mountWithConfig(
  request: GatewayRequestHandler,
  start?: (harness: ReturnType<typeof createGatewayHarness>) => void,
) {
  const harness = createGatewayHarness(createTestGatewayClient(request));
  start?.(harness);
  const runtimeConfig = createRuntimeConfigCapability(harness.gateway);
  onTestFinished(() => runtimeConfig.dispose());
  return { ...harness, runtimeConfig, ...mount({ gateway: harness.gateway, runtimeConfig }) };
}

const schemaWith = (section: string, title: string) => ({
  schema: {
    type: "object",
    properties: {
      [section]: { type: "object", properties: { value: { type: "string", title } } },
    },
  },
  uiHints: {},
  version: section,
});

beforeEach(async () => {
  await i18n.setLocale("en");
});

describe("settings sidebar links", () => {
  it("opens pages, and keeps Models current while its setup flow is open", () => {
    const { link, navigate } = mount({ basePath: "/ui" }, { activeRouteId: "model-setup" });
    expect(link("Models")).toMatchObject({
      href: "/ui/settings/model-providers",
      current: "page",
    });
    expect(link("Appearance")?.current).toBeNull();
    link("Channels")?.open();
    expect(navigate).toHaveBeenCalledWith("channels");
  });

  it("names the assistant page after the current brand", () => {
    const original = currentThemeBranding();
    onTestFinished(() => setCurrentThemeBranding(original));
    const { links } = mount();
    const label = () => links().find(({ routeId }) => routeId === "custodian")?.label;
    expect(label()).toBe("Ask OpenClaw");
    setCurrentThemeBranding({ ...original, brandName: "Moonbase" });
    flush();
    expect(label()).toBe("Ask Moonbase");
  });

  it("links plugin tabs", () => {
    const tab = { pluginId: "synthetic", id: "board", label: "Synthetic board" };
    const { link, navigate } = mount({}, { pluginTabs: [tab], activePluginTab: tab });
    const plugin = link("Synthetic board");
    expect(plugin).toMatchObject({ kind: "plugin", routeId: "plugin", current: "page" });
    plugin?.open();
    expect(navigate).toHaveBeenCalledWith(
      "plugin",
      expect.objectContaining({ search: expect.stringContaining("synthetic") }),
    );
  });
});

describe("settings search", () => {
  it("finds a static setting, and links to it on its page", async () => {
    const { sidebar, link, navigate } = mount();
    sidebar.search("collapse task progress");
    await waitForSettled(() => expect(link("Chat")).toBeDefined());
    const chat = link("Chat");
    expect(chat).toMatchObject({ kind: "setting", current: null });
    expect(chat?.href).toContain("#");
    chat?.open();
    expect(navigate).toHaveBeenCalledWith(
      chat?.routeId,
      expect.objectContaining({ hash: expect.stringMatching(/^#/u) }),
    );
    sidebar.search("");
    expect(sidebar.searchStatus()).toEqual({ kind: "idle" });
    expect(link("Channels")).toBeDefined();
  });

  it("keeps known results while the schema loads, and reports its failure until a retry", async () => {
    const config = Promise.withResolvers<unknown>();
    const schemas = Array.from({ length: 3 }, () => Promise.withResolvers<unknown>());
    let attempts = 0;
    const request = vi.fn<GatewayRequestHandler>(async (method) =>
      method === "config.get" ? config.promise : schemas[attempts++]?.promise,
    );
    const page = mountWithConfig(request, ({ publish }) => publish(false, undefined, null));
    const { sidebar, link, status } = page;
    sidebar.search("Unmatched schema field");
    await waitForSettled(() => expect(status()).toBe("loading"));
    sidebar.search("Appearance");
    expect(link("Appearance")).toBeDefined();
    page.publish(true);
    await waitForSettled(() => expect(request).toHaveBeenCalledWith("config.schema", {}));
    expect(status()).toBe("loading");

    schemas[0]?.reject(new Error("Synthetic schema unavailable"));
    await waitForSettled(() => expect(status()).toBe("error"));
    config.resolve(configSnapshot({ count: 1 }, "initial", '{"count":1}'));
    await page.runtimeConfig.ensureLoaded();
    flush();
    expect(link("Appearance")).toBeDefined();

    const retry = () => {
      const failure = sidebar.searchStatus();
      if (failure.kind === "error") {
        failure.retry();
      }
    };
    retry();
    await waitForSettled(() => expect(status()).toBe("loading"));
    schemas[1]?.resolve({ schema: { type: "object" }, uiHints: {}, version: "ready" });
    await waitForSettled(() => expect(status()).toBe("idle"));
    expect(attempts).toBe(2);
    sidebar.search("Unmatched schema field");
    await waitForSettled(() => expect(status()).toBe("empty"));

    const refreshing = page.runtimeConfig.refreshSchema();
    schemas[2]?.reject(new Error("Synthetic refresh failure"));
    await refreshing;
    await waitForSettled(() => expect(status()).toBe("error"));
  });

  it("does not wait for a schema that the operator may not read", async () => {
    const request = vi.fn<GatewayRequestHandler>(async () => configSnapshot({}, "initial", "{}"));
    const client = createTestGatewayClient(request);
    const hello = gatewayHelloForMethods(["config.schema"], ["operator.pairing"]);
    vi.spyOn(client, "auth", "get").mockReturnValue(hello.auth);
    const { sidebar, status } = mountWithConfig(request, ({ publish }) =>
      publish(true, client, hello),
    );
    sidebar.search("Unmatched schema field");
    await waitForSettled(() => expect(status()).toBe("empty"));
    expect(request).not.toHaveBeenCalled();
  });

  it("retires schema links while the search of a new connection is incomplete", async () => {
    const nextSchema = Promise.withResolvers<unknown>();
    const { sidebar, links, status, publish } = mountWithConfig(async (method) =>
      method === "config.get"
        ? configSnapshot({}, "initial", "{}")
        : schemaWith("gateway", "Census needle"),
    );
    const sectionLink = (section: string) =>
      links().find(({ href }) => href.includes(`section=${section}`));
    sidebar.search("Census needle");
    await waitForSettled(() => expect(sectionLink("gateway")).toBeDefined());

    publish(false);
    await waitForSettled(() => expect(sectionLink("gateway")).toBeUndefined());
    expect(status()).toBe("loading");
    publish(
      true,
      createTestGatewayClient((method) =>
        method === "config.get" ? configSnapshot({}, "next", "{}") : nextSchema.promise,
      ),
    );
    await waitForSettled(() => expect(status()).toBe("loading"));
    expect(sectionLink("gateway")).toBeUndefined();
    nextSchema.resolve(schemaWith("logging", "Census needle"));
    await waitForSettled(() => expect(sectionLink("logging")).toBeDefined());
    expect(sectionLink("gateway")).toBeUndefined();
    await waitForSettled(() => expect(status()).toBe("idle"));
  });
});
