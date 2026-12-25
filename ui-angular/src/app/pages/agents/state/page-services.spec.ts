import {
  Component,
  createEnvironmentInjector,
  ElementRef,
  EnvironmentInjector,
  type Type,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { createChannelCapability } from "@ui/lib/channels/index.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { ChannelsPageService } from "../../channels/state/channels-page.service";
import { ModelProvidersPageService } from "../../model-providers/state/model-providers-page.service";
import { PluginsPageService } from "../../plugins/state/plugins-page.service";
import { AgentsPageService } from "./agents-page.service";
import { ACQUIRE_CHANNELS, injectPageContext } from "./page-context";
import { createPageFixture, eventually, settle, type PageFixture } from "./testing/page-fixture";

@Component({ template: "" })
class EmptyPage {}

const authStatus = { ts: 1, providers: [], providerCapabilities: [] };
let fixture: PageFixture;
let runtime: object;
let lifetime: AbortController;
const pages: EnvironmentInjector[] = [];

beforeEach(async () => {
  lifetime = new AbortController();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: "**", component: EmptyPage }]),
      { provide: APPLICATION_RUNTIME, useFactory: () => runtime },
    ],
  });
  fixture = await createPageFixture({
    methods: [
      "models.authStatus",
      "models.list",
      "channels.status",
      "plugins.list",
      "plugins.inspect",
      "acpx.agents.list",
      "usage.status",
    ],
    handlers: {
      "models.authStatus": () => authStatus,
      "models.list": () => ({ models: [] }),
      "acpx.agents.list": () => ({ agents: [] }),
      "usage.status": () => ({ updatedAt: 1, providers: [] }),
      "plugins.catalog.browse": () => ({ items: [] }),
      "plugins.list": () => ({ plugins: [], diagnostics: [], mutationAllowed: true }),
      "channels.status": () => ({
        ts: 1,
        channelOrder: ["telegram"],
        channelLabels: { telegram: "Telegram" },
        channels: {},
        channelAccounts: {},
        channelDefaultAccountId: {},
      }),
    },
  });
  const { context } = fixture;
  runtime = {
    basePath: "",
    resourceBasePath: "",
    signal: lifetime.signal,
    connectionBootstrap: null,
    preferences: { settings: { sidebarEntries: [] }, subscribe: () => () => {} },
    gateway: context.gateway,
    agents: context.agents,
    agentIdentity: context.agentIdentity,
    agentSelection: context.agentSelection,
    settingsAgentSelection: context.settingsAgentSelection,
    config: context.config,
    runtimeConfig: context.runtimeConfig,
    sessions: context.sessions,
  };
});
afterEach(() => {
  pages.splice(0).forEach((page) => page.destroy());
  fixture.dispose();
  vi.restoreAllMocks();
});

async function open<T>(service: Type<T>, url: string) {
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const injector = createEnvironmentInjector(
    [service, { provide: ElementRef, useValue: new ElementRef(document.createElement("div")) }],
    TestBed.inject(EnvironmentInjector),
  );
  pages.push(injector);
  return {
    page: injector.get(service),
    visit: (next: string) => router.navigateByUrl(next),
    close: () => {
      pages.splice(pages.indexOf(injector), 1);
      injector.destroy();
    },
  };
}

it("follows the agent in the address", async () => {
  const { page, visit } = await open(AgentsPageService, "/settings/agents/writer/tools");
  await eventually(() => expect(page.view().selectedAgentId).toBe("writer"));
  expect(page.view().readData().agentsPanel).toBe("tools");
  await visit("/settings/agents/main");
  await eventually(() => expect(page.view().selectedAgentId).toBe("main"));
  expect(page.routePending()).toBe(false);
  expect(page.routeError()).toBeNull();
});

it("confirms a copied agent id until another agent is shown", async () => {
  vi.stubGlobal("navigator", {
    ...navigator,
    clipboard: { writeText: vi.fn(async () => {}) },
  });
  try {
    const { page } = await open(AgentsPageService, "/settings/agents/main");
    await eventually(() => expect(page.view().selectedAgentId).toBe("main"));
    await page.copyAgentId();
    expect(page.idCopied()).toBe(true);
    fixture.select("writer");
    expect(page.idCopied()).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("keeps one live channel owner after the page that created it closed", async () => {
  const first = await open(ChannelsPageService, "/channels");
  await eventually(() => expect(first.page.props().channels.channelsSnapshot).not.toBeNull());
  const owner = TestBed.inject(ACQUIRE_CHANNELS)(createChannelCapability);
  first.close();
  const second = await open(ChannelsPageService, "/channels");
  expect(TestBed.inject(ACQUIRE_CHANNELS)(createChannelCapability)).toBe(owner);
  fixture.handlers["channels.status"] = () => ({
    ts: 2,
    channelOrder: ["discord"],
    channelLabels: { discord: "Discord" },
    channels: {},
    channelAccounts: {},
    channelDefaultAccountId: {},
  });
  // A refresh asked for while the page still reads joins that read.
  await eventually(() => expect(second.page.props().channels.channelsLoading).toBe(false));
  second.page.props().onRefresh(true);
  await eventually(() =>
    expect(second.page.props().channels.channelsSnapshot?.channelOrder).toEqual(["discord"]),
  );
});

it("creates no channel owner once the application ended", () => {
  lifetime.abort();
  expect(() => TestBed.inject(ACQUIRE_CHANNELS)(createChannelCapability)).toThrow();
});

it("shares the plugin list between filters and reads it again for another page", async () => {
  const { page, visit } = await open(PluginsPageService, "/settings/plugins");
  await eventually(() => expect(page.state().result).not.toBeNull());
  expect(page.page.surface).toBe("settings");
  const reads = fixture.calls("plugins.list").length;
  await visit("/plugins");
  await eventually(() => expect(page.page.surface).toBe("discovery"));
  await eventually(() => expect(fixture.calls("plugins.list")).toHaveLength(reads + 1));
  await visit("/plugins?category=tools");
  await settle();
  expect(fixture.calls("plugins.list")).toHaveLength(reads + 1);
});

it("opens a separate page for first run and drops the read it replaced", async () => {
  const held = createDeferred<unknown>();
  fixture.handlers["models.authStatus"] = () => held.promise;
  const { page, visit } = await open(ModelProvidersPageService, "/settings/model-providers");
  await eventually(() => expect(fixture.calls("models.authStatus").length).toBeGreaterThan(0));
  const settings = page.page();
  fixture.handlers["models.authStatus"] = () => authStatus;
  // Reads for the same agent are shared, so the replaced one must belong to another agent.
  fixture.select("writer");
  await visit("/settings/model-providers?firstRun=1");
  await eventually(() => expect(page.view()?.providerDetailsReady).toBe(true));
  const firstRun = page.page();
  expect(firstRun).not.toBe(settings);
  held.resolve({ ts: 1, providers: [{ provider: "stale", status: "ok", profiles: [] }] });
  await settle();
  expect(page.page()).toBe(firstRun);
  expect(page.view()?.cards.map((card) => card.id)).not.toContain("stale");
  expect(page.routeError()).toBeNull();
});

it("names a context member that is not provided", () => {
  const context = TestBed.runInInjectionContext(injectPageContext);
  expect(() => Reflect.get(context, "missingMember")).toThrow("ApplicationContext.missingMember");
});
