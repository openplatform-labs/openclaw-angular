import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { RouteLocation } from "@openclaw/uirouter";
import { setPluginTabSlugs } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createGatewayFixture, gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { LOGBOOK_VIEW } from "./logbook/logbook-host";
import { PluginPage } from "./plugin.page";

const TABS = [
  { pluginId: "logbook", id: "logbook", label: "Logbook" },
  { pluginId: "notes", id: "board", label: "Notes", path: "/plugins/notes/board" },
] as unknown as NonNullable<ApplicationGatewaySnapshot["hello"]>["controlUiTabs"];

beforeEach(() => i18n.setLocale("en"));
afterEach(() => setPluginTabSlugs(undefined));

function mount(options: {
  search: string;
  phase?: ApplicationGatewaySnapshot["phase"];
  errors?: { pluginId: string; message: string }[];
}) {
  const connected = (phase: string) => (phase === "connected" ? helloWithTabs() : null);
  const helloWithTabs = () => ({ ...gatewayHello(), controlUiTabs: TABS });
  const phase = options.phase ?? "connected";
  const gateway = createGatewayFixture({ phase, hello: connected(phase) });
  const loading = new Set<string>();
  const listeners = new Set<() => void>();
  const plugins = {
    errors: options.errors ?? [],
    registrations: () => [],
    isLoading: (pluginId: string) => loading.has(pluginId),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const location = signal<RouteLocation>({ pathname: "/plugin", search: options.search, hash: "" });
  const router = { getState: () => ({ location: location() }), subscribe: () => () => {} };
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: gateway.gateway },
      { provide: CONTROL_UI_BASE_PATH, useValue: "" },
      {
        provide: APPLICATION_CONTEXT,
        // SAFETY: the page and the host of the Logbook read nothing else of the context here.
        useValue: {
          basePath: "",
          config: { current: { embedSandboxMode: "scripts" } },
          gateway: gateway.gateway,
          plugins,
          router,
        } as unknown as ApplicationContext,
      },
      { provide: LOGBOOK_VIEW, useValue: () => new Promise(() => {}) },
      { provide: ROUTE_PAGE, useValue: { location, connect: () => {} } },
    ],
  });
  const fixture = TestBed.createComponent(PluginPage);
  fixture.componentRef.setInput("routeId", "plugin");
  TestBed.tick();
  const host: HTMLElement = fixture.nativeElement;
  return {
    host,
    heading: () => host.querySelector("h1")?.textContent,
    text: () => host.querySelector('[role="status"]')?.textContent.replace(/\s+/gu, " ").trim(),
    waiting: () => host.querySelector("app-loading-state") !== null,
    go(search: string) {
      location.set({ pathname: "/plugin", search, hash: "" });
      TestBed.tick();
    },
    connect() {
      gateway.publish({ phase: "connected", hello: helloWithTabs() });
      TestBed.tick();
    },
    setLoading(pluginId: string, busy: boolean) {
      if (busy) loading.add(pluginId);
      else loading.delete(pluginId);
      for (const listener of listeners) listener();
      TestBed.tick();
    },
  };
}

it("shows the web page of the tab", () => {
  const page = mount({ search: "?plugin=notes&id=board" });
  const frame = page.host.querySelector("iframe");
  expect(frame?.getAttribute("src")).toBe("/plugins/notes/board");
  expect(frame?.title).toBe("Notes");
  expect(page.heading()).toBeUndefined();
});

it("shows the Logbook, which needs no plugin host, and leaves it for another tab", () => {
  const page = mount({ search: "?plugin=logbook&id=logbook" });
  expect(page.host.querySelector("app-logbook-host")).not.toBeNull();
  expect(page.heading()).toBeUndefined();
  page.go("?plugin=notes&id=board");
  expect(page.host.querySelector("app-logbook-host")).toBeNull();
  expect(page.host.querySelector("iframe")).not.toBeNull();
});

it("waits for the gateway before it says that there is no such tab", () => {
  const page = mount({ search: "?plugin=gone&id=tab", phase: "connecting" });
  expect(page.waiting()).toBe(true);
  page.setLoading("gone", true);
  page.connect();
  expect(page.waiting()).toBe(true);
  page.setLoading("gone", false);
  expect(page.waiting()).toBe(false);
  expect(page.heading()).toBe("Plugin");
  expect(page.text()).toMatch(/^Plugin panel unavailable/u);
  expect(page.text()).toContain("is not active on the connected gateway");
  expect([...page.host.querySelectorAll("a")].map((link) => link.getAttribute("href"))).toEqual([
    "/plugins",
    "/chat",
  ]);
});

it("shows why the view of the plugin did not load", () => {
  const page = mount({
    search: "?plugin=board&id=tab",
    errors: [
      { pluginId: "other", message: "Not this one." },
      { pluginId: "board", message: "The bundle is missing." },
    ],
  });
  expect(page.text()).toContain("The bundle is missing.");
  expect(page.text()).not.toContain("Not this one.");
});
