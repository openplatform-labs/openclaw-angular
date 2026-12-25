import { provideLocationMocks } from "@angular/common/testing";
import { Component, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlSerializer } from "@angular/router";
import { routeIdFromPath } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { loadSettings } from "@ui/app/settings.ts";
import { ACQUIRE_CHANNELS, APPLICATION_UPDATES } from "../../pages/agents/state/page-context";
import { CRON_CHANNELS } from "../../pages/cron/state/cron-context";
import { AUTOMATION_RESULT_READER } from "../../pages/cron/state/result-reader.token";
import { SESSIONS_APPLICATION_CONTEXT } from "../../pages/sessions/state/sessions-context";
import { createPageInjector } from "../adapters/testing/gateway-fixture";
import { provideUiDialogs } from "../dialogs/ui-dialogs";
import { RawUrlSerializer } from "../routing/raw-url-serializer";
import { provideApplicationContext } from "./application-context.providers";
import { APPLICATION_CONTEXT, APPLICATION_CONTEXT_OWNER } from "./application-context.token";
import { APPLICATION_RUNTIME } from "./application-runtime.token";
import { installGatewaySocket, type SocketHandlers } from "./testing/gateway-socket";

const HOME = window.location.href;

@Component({ template: "" })
class PageStub {}

afterEach(() => {
  TestBed.resetTestingModule();
  window.history.replaceState(null, "", HOME);
  document.head.querySelectorAll("link").forEach((link) => link.remove());
});

async function start(
  handlers: SocketHandlers = {},
  url = "/chat",
  auth?: Parameters<typeof installGatewaySocket>[1],
) {
  window.history.replaceState(null, "", url);
  const socket = installGatewaySocket(handlers, auth);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        (["chat", "cron", "sessions"] as const).map((routeId) => ({
          matcher: (segments) =>
            routeIdFromPath(`/${segments.map(({ path }) => path).join("/")}`) === routeId
              ? { consumed: segments }
              : null,
          loadComponent: () => PageStub,
          data: { routeId },
        })),
      ),
      provideLocationMocks(),
      { provide: UrlSerializer, useClass: RawUrlSerializer },
      provideUiDialogs(),
      provideApplicationContext(),
    ],
  });
  const context = TestBed.inject(APPLICATION_CONTEXT);
  const runtime = TestBed.inject(APPLICATION_RUNTIME);
  await runtime.start();
  await vi.waitFor(() => expect(runtime.gateway.snapshot.phase).toBe("connected"));
  return { context, runtime, socket };
}

it("shares the runtime's stores and one instance with the page state folders", async () => {
  const { context, runtime } = await start();
  expect(TestBed.inject(SESSIONS_APPLICATION_CONTEXT)).toBe(context);
  expect(TestBed.inject(APPLICATION_UPDATES)).toBe(context.overlays);
  expect(TestBed.inject(AUTOMATION_RESULT_READER)).toBe(context.sidebarAttention);
  expect(context.sessions).toBe(runtime.sessions);
  expect(context.theme).toBe(runtime.preferences);
});

it("creates channels once, for the application instead of the first page", async () => {
  const status = vi.fn(() => ({ ts: 1, channels: {}, channelAccounts: {} }));
  const { context } = await start({ "channels.status": status });
  const page = createPageInjector();
  const channels = page.runInContext(() => inject(CRON_CHANNELS)());
  page.destroy();
  const create = vi.fn<Parameters<ApplicationContext["acquireChannels"]>[0]>();
  expect(TestBed.inject(ACQUIRE_CHANNELS)(create)).toBe(channels);
  expect(context.acquireChannels(create)).toBe(channels);
  expect(create).not.toHaveBeenCalled();

  const changed = vi.fn();
  channels.subscribe(changed);
  await channels.refresh(false);
  expect(status).toHaveBeenCalledOnce();
  expect(changed).toHaveBeenCalled();
  expect(channels.state.channelsSnapshot).toMatchObject({ ts: 1 });

  const dispose = vi.spyOn(channels, "dispose");
  TestBed.resetTestingModule();
  expect(dispose).toHaveBeenCalledOnce();
  expect(() => context.acquireChannels(create)).toThrow();
});

it("announces the observer and resumes placements on every connection", async () => {
  const visibility = vi.fn(() => ({}));
  const { context, socket } = await start({ "sessions.observer.visibility": visibility });
  await vi.waitFor(() => expect(visibility).toHaveBeenCalledOnce());
  const resume = vi.spyOn(context.placementStartup, "resumeRecovery");
  socket.current().close(1006, "lost");
  await vi.waitFor(() => expect(visibility).toHaveBeenCalledTimes(2), 5_000);
  await vi.waitFor(() => expect(resume).toHaveBeenCalledOnce());
});

it("queues approvals and holds config writes while an update runs", async () => {
  const update = Promise.withResolvers<unknown>();
  const { context, runtime, socket } = await start({
    "update.run": () => update.promise,
    "update.status": () => ({}),
    "approval.resolve": () => ({}),
  });
  const suspended = vi.spyOn(runtime.runtimeConfig, "setWritesSuspended");
  const { overlays } = context;
  socket.current().emit("exec.approval.requested", {
    id: "approval-1",
    createdAtMs: Date.now(),
    expiresAtMs: Date.now() + 60_000,
    request: { command: "ls" },
  });
  await vi.waitFor(() => expect(overlays.snapshot.approvalQueue).toHaveLength(1));
  await overlays.decideApproval("deny", "approval-1");
  expect(socket.calls("approval.resolve")).toMatchObject([
    { params: { id: "approval-1", decision: "deny" } },
  ]);

  void overlays.runUpdate();
  await vi.waitFor(() => expect(overlays.snapshot.updateRunning).toBe(true));
  expect(suspended).toHaveBeenLastCalledWith(true, expect.any(Function));
  expect(TestBed.inject(APPLICATION_UPDATES)?.snapshot.updateRunning).toBe(true);
});

it("persists the sidebar order and publishes it", async () => {
  const { context } = await start();
  const seen: (readonly string[])[] = [];
  const stop = context.navigation.subscribe((next) => seen.push(next.pinnedAgentIds));
  context.navigation.update({ pinnedAgentIds: ["a"], navCollapsed: true });
  expect(seen.at(-1)).toEqual(["a"]);
  expect(context.navigation.snapshot).toMatchObject({ navCollapsed: true, pinnedAgentIds: ["a"] });
  expect(loadSettings().pinnedAgentIds).toEqual(["a"]);
  stop();
});

it("navigates with the Angular Router and reports the shell's outlet", async () => {
  const { context } = await start();
  const angular = TestBed.inject(Router);
  await context.navigateAndWait("cron", { search: "?job=a" });
  expect(angular.url).toBe("/automations?job=a");
  expect(context.router.getState().matches[0]?.routeId).toBe("cron");
  context.replace("sessions");
  await vi.waitFor(() => expect(angular.url).toBe("/sessions"));

  const owner = TestBed.inject(APPLICATION_CONTEXT_OWNER);
  expect(context.routeOutlet).toBeUndefined();
  const routeOutlet = { settlePresentation: async () => undefined };
  // SAFETY: only the identity of the outlet matters here.
  owner.setShell({
    element: document.body,
    routeOutlet: routeOutlet as unknown as NonNullable<ApplicationContext["routeOutlet"]>,
  });
  expect(context.routeOutlet).toBe(routeOutlet);
  owner.setShell(null);
  expect(context.routeOutlet).toBeUndefined();
});

it("reports a native plugin UI that the Gateway does not serve as failed", async () => {
  const report = vi.fn((_params: unknown) => ({}));
  const { context } = await start({
    "plugins.controlUi.list": () => ({
      revision: "1",
      plugins: [
        {
          pluginId: "demo",
          name: "Demo",
          revision: "r1",
          entryUrl: "/plugins/demo/r1/index.js",
          styles: [],
        },
      ],
      diagnostics: [],
    }),
    "plugins.controlUi.report": report,
  });
  const { plugins } = context;
  await vi.waitFor(() => expect(report).toHaveBeenCalled());
  expect(plugins.registryStatus).toBe("complete");
  expect(plugins.hasPlugins).toBe(false);
  expect(plugins.registrations("pages")).toEqual([]);
  expect(plugins.errors).toEqual([
    { pluginId: "demo", message: expect.stringContaining("served by this web app’s Gateway") },
  ]);
  expect(report.mock.calls[0]?.[0]).toMatchObject({
    reports: [{ pluginId: "demo", status: "failed" }],
  });
});

it("frees background work when chat is left", async () => {
  const { context } = await start();
  await context.navigateAndWait("chat");
  context.connectionBootstrap.setForegroundRoute("agent:main:main");
  const task = vi.fn(async () => undefined);
  const queued = context.connectionBootstrap.run("work", task, { background: true });
  await Promise.resolve();
  expect(task).not.toHaveBeenCalled();
  await context.navigateAndWait("cron");
  await queued;
  expect(task).toHaveBeenCalledOnce();
});

it.each([
  ["/", true],
  ["/automations", false],
])("opens the guest welcome session on the default landing only: %s", async (url, opened) => {
  const ensure = vi.fn(() => ({
    status: "ready",
    sessionKey: "agent:main:welcome",
    agentId: "main",
    created: true,
  }));
  const { context, socket } = await start({ "visitor-access.welcome.ensure": ensure }, url, {
    role: "operator",
    scopes: ["operator.sessions.read"],
    sessionCap: "view",
  });
  const angular = TestBed.inject(Router);
  angular.initialNavigation();
  await vi.waitFor(() => expect(ensure).toHaveBeenCalledOnce());
  if (opened) {
    await vi.waitFor(() => expect(angular.url).toContain("welcome"));
  } else {
    // The opened case above needs far less time than this.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(angular.url).not.toContain("welcome");
  }
  expect(context.guestWelcome?.presentation).toEqual({ kind: "hidden" });
  expect(socket.calls("visitor-access.welcome.ensure")).toHaveLength(1);
});

it("ends with the application", async () => {
  const { context, socket } = await start();
  const dispose = vi.spyOn(context.overlays, "dispose");
  const count = socket.sockets.length;
  TestBed.resetTestingModule();
  expect(context.lifecycleAbortSignal?.aborted).toBe(true);
  expect(dispose).toHaveBeenCalledOnce();
  expect(socket.current().readyState).toBe(3);
  expect(socket.sockets).toHaveLength(count);
});
