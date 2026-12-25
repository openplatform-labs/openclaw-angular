import type { ControlUiView } from "@openclaw-src/plugin-sdk/control-ui.ts";
import type { RouteLocation } from "@openclaw/uirouter";
import type {
  GatewayBrowserClient,
  GatewayControlUiPluginTab,
  GatewayHelloOk,
} from "@ui/api/gateway.ts";
import {
  type ApplicationConfigCapability,
  createApplicationConfigCapability,
} from "@ui/app/config.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { onTestFinished, vi } from "vitest";
import {
  CONTROL_UI_PLUGIN_AUTH_PROBE_MESSAGE,
  CONTROL_UI_PLUGIN_AUTH_PROBE_ORIGIN_QUERY,
  CONTROL_UI_PLUGIN_AUTH_PROBE_QUERY,
} from "@openclaw-src/gateway/control-ui-plugin-frame-contract.ts";
import { flush } from "../../../../chat/tools/cards/testing/settle";
import { mountView } from "../../../../chat/tools/rich-cards/testing/mount-view";
import { createGatewayFixture } from "../../../../core/adapters/testing/gateway-fixture";
import { provideContext } from "../../../../shared/plugin-host/testing/plugin-host";
import { PluginPageHost } from "../plugin-page-host";

/** Test support only. From plugin-page.test-support.tsx of ui/src. */
export type ApplicationConfig = ApplicationConfigCapability["current"];

export function pluginConfig(
  pluginFrameGrants: ApplicationConfig["pluginFrameGrants"] = [
    { pluginId: "external-plugin", path: "/plugins/external", match: "prefix" },
  ],
): ApplicationConfig {
  return {
    ...createApplicationConfigCapability({ resourceBasePath: "" }).current,
    embedSandboxMode: "scripts",
    pluginFrameGrants,
  };
}

/** What a plugin registers as its page. Its view gets no services of the application. */
export function pageRegistration(key: string, mount: ControlUiView<unknown>) {
  const host = { sessions: {}, agents: {}, navigation: {}, ui: {}, components: {} };
  const { signal } = new AbortController();
  return { key, pluginId: key.split("/")[0], host, signal, value: { mount } };
}

/** Listeners that a test can call, as a store of ui/src does. */
export function createPublisher() {
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish: () => {
      for (const listener of [...listeners]) listener();
      flush();
    },
  };
}

export function createPage(
  controlUiTabs: GatewayControlUiPluginTab[],
  client: GatewayBrowserClient | null = null,
  configure: (
    gateway: ApplicationContext["gateway"],
    hello: GatewayHelloOk,
  ) => Partial<ApplicationContext> = () => ({}),
) {
  const hello: GatewayHelloOk = {
    type: "hello-ok",
    protocol: 3,
    auth: { role: "operator", scopes: ["operator.write"] },
    controlUiTabs,
  };
  const fixture = createGatewayFixture({ client, hello, sessionKey: "main" });
  const { gateway } = fixture;
  let location: RouteLocation = { pathname: "/plugin", search: "", hash: "" };
  const routerListeners = new Set<(state: { location: RouteLocation }) => void>();
  // Only what the page reads of the context.
  const context = {
    basePath: "",
    gateway,
    config: { current: pluginConfig([]), refresh: vi.fn(async () => null) },
    router: {
      getState: () => ({ location }),
      subscribe: (listener: (state: { location: RouteLocation }) => void) => {
        routerListeners.add(listener);
        return () => routerListeners.delete(listener);
      },
    },
    ...configure(gateway, hello),
  } as unknown as ApplicationContext;
  provideContext(context);
  const [tab] = controlUiTabs;
  const view = mountView(PluginPageHost, {
    pluginId: tab?.pluginId ?? "",
    tabId: tab?.id ?? "",
    params: {},
    label: "",
  });
  const page = view.host.querySelector<HTMLElement>("openclaw-plugin-page")!;
  return {
    ...view,
    gateway,
    hello,
    /** The live object of the gateway. Changing it says nothing before `notify()`. */
    snapshot: gateway.snapshot,
    page,
    frame: () => page.querySelector("iframe"),
    text: () => page.textContent.replace(/\s+/gu, " "),
    waiting: () => page.querySelector('[aria-label="Loading…"]') !== null,
    notify: () => {
      fixture.mutate({});
      flush();
    },
  };
}

/**
 * The answers of the hidden frames that check the access to a page. `calls` has their addresses,
 * without the parameters of the check. `results` come first; after them every check succeeds.
 */
export function answerProbes() {
  const calls: string[] = [];
  const results: Promise<boolean>[] = [];
  const append = document.body.append.bind(document.body);
  const spy = vi.spyOn(document.body, "append").mockImplementation((...nodes) => {
    append(...nodes);
    for (const node of nodes) {
      if (!(node instanceof HTMLIFrameElement) || !node.src) continue;
      const url = new URL(node.src);
      const nonce = url.searchParams.get(CONTROL_UI_PLUGIN_AUTH_PROBE_QUERY);
      if (!nonce) continue;
      url.searchParams.delete(CONTROL_UI_PLUGIN_AUTH_PROBE_QUERY);
      url.searchParams.delete(CONTROL_UI_PLUGIN_AUTH_PROBE_ORIGIN_QUERY);
      calls.push(url.pathname + url.search + url.hash);
      void (results.shift() ?? Promise.resolve(true)).then((available) => {
        if (available && node.isConnected) {
          postFrom(node.contentWindow, { type: CONTROL_UI_PLUGIN_AUTH_PROBE_MESSAGE, nonce });
        }
      });
    }
  });
  onTestFinished(() => spy.mockRestore());
  return { calls, results };
}

export function postFrom(
  source: Window | null,
  data: unknown,
  origin = "null",
  ports: MessagePort[] = [],
): void {
  window.dispatchEvent(new MessageEvent("message", { source, data, origin, ports }));
}
