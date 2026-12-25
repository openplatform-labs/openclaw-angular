import { Component, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import {
  forgetSectionLocation,
  sectionLocation,
} from "../../../core/navigation/section-navigation";
import type { ApplicationRuntime } from "../../../core/runtime/application-runtime";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { CRON_CHANNELS } from "./cron-context";
import { CronPageStore } from "./cron-page.store";
import { prefetchCronInventory } from "./prefetch-inventory";
import { createCronSessionTargetLabel } from "./session-target-label";
import {
  callsFor,
  controlVisibility,
  createCronContext,
  createCronGateway,
  createCronJob,
  cronClient,
  cronRpc,
  listResponse,
  operatorHello,
  settle,
  waitFor,
} from "./testing/cron-fixture";

@Component({ selector: "app-cron-host", template: "", providers: [CronPageStore] })
class CronHost {
  readonly store = inject(CronPageStore);
}

@Component({ selector: "app-elsewhere", template: "" })
class Elsewhere {}

function provide(request: ReturnType<typeof cronRpc>, sessions: object = {}) {
  const gateway = createCronGateway(cronClient(request));
  const { context } = createCronContext(gateway.gateway);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: "automations", component: CronHost },
        { path: "**", component: Elsewhere },
      ]),
      // SAFETY: the automations page reads only these members of the runtime.
      {
        provide: APPLICATION_RUNTIME,
        useValue: { ...context, sessions } as unknown as ApplicationRuntime,
      },
      { provide: APPLICATION_GATEWAY, useValue: gateway.gateway },
      { provide: CRON_CHANNELS, useValue: context.channels },
    ],
  });
  return { gateway, context };
}

afterEach(() => {
  forgetSectionLocation("automations");
  vi.restoreAllMocks();
});

describe("CronPageStore", () => {
  async function open(url: string) {
    const jobs = [createCronJob("one", { name: "First" }), createCronJob("two")];
    const request = cronRpc({
      "cron.list": () => listResponse(jobs),
      "cron.get": (params) => jobs.find((job) => job.id === (params as { id: string }).id),
    });
    const { gateway } = provide(request);
    const harness = await RouterTestingHarness.create();
    const host = await harness.navigateByUrl(url, CronHost);
    const router = TestBed.inject(Router);
    return { harness, host, store: host.store, router, request, gateway };
  }

  it("follows the job and activity of the URL and remembers them for the section", async () => {
    const { harness, store, gateway } = await open("/automations?job=one");
    await waitFor(() =>
      expect(store.view()).toMatchObject({ mode: "job", form: { name: "First" } }),
    );
    expect(sectionLocation(gateway.gateway, "automations")?.options.search).toBe("?job=one");
    await harness.navigateByUrl("/automations?job=two");
    await waitFor(() => expect(store.view().editingJob?.id).toBe("two"));
    await harness.navigateByUrl("/automations?activity");
    await waitFor(() =>
      expect(store.view()).toMatchObject({ mode: "overview", activityOpen: true }),
    );
    expect(sectionLocation(gateway.gateway, "automations")?.options.search).toBe("?activity");
  });

  it("returns to the last opened automation, until its panel is closed", async () => {
    const { harness, store, router } = await open("/automations?job=one");
    await waitFor(() => expect(store.view().mode).toBe("job"));
    await harness.navigateByUrl("/elsewhere");
    const next = (await harness.navigateByUrl("/automations", CronHost)).store;
    await waitFor(() => expect(router.url).toBe("/automations?job=one"));
    await waitFor(() => expect(next.view().editingJob?.id).toBe("one"));
    next.closePanel();
    await waitFor(() => expect(router.url).toBe("/automations"));
    await waitFor(() => expect(next.view().mode).toBe("overview"));
    await harness.navigateByUrl("/elsewhere");
    await harness.navigateByUrl("/automations");
    await settle();
    expect(router.url).toBe("/automations");
  });

  it("opens the creation form for ?new and closes it again", async () => {
    const { store, router } = await open("/automations?new");
    await waitFor(() => expect(store.view().mode).toBe("create"));
    store.closePanel();
    await waitFor(() => expect(router.url).toBe("/automations"));
    expect(store.view().mode).toBe("overview");
  });

  it("leaves the URL and the section behind when the view closes the panel", async () => {
    const { store, router, gateway } = await open("/automations?job=one");
    await waitFor(() => expect(store.view().mode).toBe("job"));
    store.view().onClosePanel();
    await waitFor(() => expect(router.url).toBe("/automations"));
    expect(store.view().mode).toBe("overview");
    expect(sectionLocation(gateway.gateway, "automations")).toBeFalsy();
  });

  it("updates the view when only a field of the state changed", async () => {
    const { store } = await open("/automations?new");
    await waitFor(() => expect(store.view().mode).toBe("create"));
    store.actions.onFormChange({ name: "Typed" });
    expect(store.view().form.name).toBe("Typed");
  });

  it("stops with its component", async () => {
    const { harness, request, gateway } = await open("/automations");
    await settle();
    await harness.navigateByUrl("/elsewhere");
    request.mockClear();
    gateway.emit();
    await settle();
    expect(callsFor(request, "cron.list")).toHaveLength(0);
  });
});

it("labels session targets with the title from the live session list", () => {
  const key = "agent:main:planning";
  const listeners = new Set<() => void>();
  const sessions = {
    canonicalListReady: true,
    state: { result: { sessions: [{ key, label: "Weekly planning" }] }, resultCached: false },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const { gateway } = provide(cronRpc(), sessions);
  const label = TestBed.runInInjectionContext(createCronSessionTargetLabel);
  expect(label(`session:${key}`)).toBe("Weekly planning");
  expect(label("isolated")).toBe("isolated");
  expect(label("session:agent:main:main")).toBe("session:agent:main:main");
  expect(label("session:agent:main:unknown")).toBe("session:agent:main:unknown");
  sessions.state = { ...sessions.state, resultCached: true };
  listeners.forEach((listener) => listener());
  expect(label(`session:${key}`)).toBe(`session:${key}`);
  sessions.state = { ...sessions.state, resultCached: false };
  listeners.forEach((listener) => listener());
  gateway.publish({ phase: "reconnecting" });
  expect(label(`session:${key}`)).toBe(`session:${key}`);
});

it("prefetches the inventory only when it may be read", async () => {
  const request = cronRpc();
  const { gateway, context } = provide(request);
  const visibility = controlVisibility("hidden");
  prefetchCronInventory(context, new AbortController().signal);
  expect(request).not.toHaveBeenCalled();
  visibility("visible");
  gateway.publish({ hello: operatorHello([]) });
  prefetchCronInventory(context, new AbortController().signal);
  expect(request).not.toHaveBeenCalled();
  gateway.publish({ hello: operatorHello(["operator.read"]) });
  prefetchCronInventory(context, new AbortController().signal);
  await waitFor(() => expect(callsFor(request, "cron.list")).toHaveLength(1));
  expect(callsFor(request, "cron.list")[0]?.[1]).toMatchObject({ agentId: "main" });
});
