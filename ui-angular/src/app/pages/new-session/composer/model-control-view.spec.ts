import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayAgentRow, ModelCatalogEntry } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { invalidateModelCatalogCache } from "@ui/lib/model-catalog-cache.ts";
import {
  NewSessionModelControl,
  type NewSessionModelRenderOptions,
} from "@ui/pages/new-session/model-control.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createNewSessionModelControlView } from "./model-control-view";

const MODELS: ModelCatalogEntry[] = [
  { id: "gpt-5.5", name: "GPT 5.5", provider: "openai", reasoning: true },
  { id: "fixture-alternative", name: "Alternative", provider: "openai", reasoning: true },
];

type Owner = "gateway" | "agents" | "sessions" | "config";

function contextWith(models: Promise<{ models: ModelCatalogEntry[] }>) {
  const request = vi.fn(async () => models);
  const listeners: Record<Owner, Set<() => void>> = {
    gateway: new Set(),
    agents: new Set(),
    sessions: new Set(),
    config: new Set(),
  };
  const subscribe = (owner: Owner) => (listener: () => void) => {
    listeners[owner].add(listener);
    return () => listeners[owner].delete(listener);
  };
  const sessions = {
    subscribe: subscribe("sessions"),
    state: {
      result: {
        defaults: { model: "openai/gpt-5.5", modelProvider: "openai" },
        sessions: [],
      } as { defaults: Record<string, unknown>; sessions: unknown[] },
    },
  };
  const snapshot: { phase: string; client: object; hello: object } = {
    phase: "connected",
    client: { request },
    hello: {
      features: { methods: [] },
      auth: { role: "operator", scopes: ["operator.admin"] },
    },
  };
  const agents = {
    subscribe: subscribe("agents"),
    state: { agentsList: null as object | null, agentsLoading: false },
  };
  // SAFETY: the model control reads only these parts of the context.
  const context = {
    agents,
    sessions,
    config: { subscribe: subscribe("config"), current: {} },
    gateway: {
      subscribe: subscribe("gateway"),
      subscribeEvents: () => () => undefined,
      snapshot,
    },
  } as unknown as ApplicationContext;
  return {
    context,
    agents,
    listeners,
    request,
    sessions,
    snapshot,
    publish: (owner: Owner) => {
      listeners[owner].forEach((listener) => listener());
      TestBed.tick();
    },
  };
}

function mount(fixture: ReturnType<typeof contextWith>, agent?: GatewayAgentRow) {
  const control = new NewSessionModelControl(() => undefined);
  onTestFinished(() => control.reset());
  const options = signal<NewSessionModelRenderOptions & { showEffort?: boolean }>({
    ...(agent ? { agent } : {}),
    agentId: "main",
    context: fixture.context,
    sending: false,
  });
  const injector = createPageInjector();
  const view = runInInjectionContext(injector, () =>
    createNewSessionModelControlView(() => ({ ...options(), control })),
  );
  TestBed.tick();
  return { control, injector, options, view, render: vi.spyOn(control, "renderProps") };
}

const agentRow = (): GatewayAgentRow => ({ id: "main", model: { primary: "openai/gpt-5.5" } });

afterEach(() => vi.restoreAllMocks());

it("follows its owners and ignores unrelated sessions", async () => {
  const fixture = contextWith(Promise.resolve({ models: MODELS }));
  const agent = agentRow();
  const { control, render, view } = mount(fixture, agent);
  control.load(fixture.context, "main", true, { agent });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(view.controls().modelCatalog).toHaveLength(2);
  });
  for (const owner of ["gateway", "agents", "config"] as const) {
    render.mockClear();
    fixture.publish(owner);
    view.controls();
    expect(render, owner).toHaveBeenCalledOnce();
  }
  render.mockClear();
  fixture.sessions.state.result.sessions.push({ key: "agent:main:unrelated" });
  fixture.publish("sessions");
  view.controls();
  expect(render).not.toHaveBeenCalled();
  fixture.sessions.state.result = {
    ...fixture.sessions.state.result,
    defaults: { model: "fixture-alternative", modelProvider: "openai" },
  };
  fixture.publish("sessions");
  view.controls();
  expect(render).toHaveBeenCalledOnce();
});

it("shows a choice at once and reads again when the catalog went stale", async () => {
  const fixture = contextWith(Promise.resolve({ models: MODELS }));
  const agent = agentRow();
  const { control, render, view } = mount(fixture, agent);
  control.load(fixture.context, "main", true, { agent });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(view.controls().modelCatalog).toHaveLength(2);
  });
  control.selectModel("openai/fixture-alternative");
  await vi.waitFor(() => {
    TestBed.tick();
    const { modelOverrides, sessionKey } = view.controls();
    expect(modelOverrides?.[sessionKey]).toBe("openai/fixture-alternative");
  });
  render.mockClear();
  invalidateModelCatalogCache(fixture.context.gateway.snapshot.client!, { agentId: "main" });
  TestBed.tick();
  view.controls();
  expect(render).toHaveBeenCalled();
});

it("follows another context and leaves the first one", () => {
  const first = contextWith(Promise.resolve({ models: MODELS }));
  const second = contextWith(Promise.resolve({ models: MODELS }));
  const { injector, options, view } = mount(first);
  expect(first.listeners.gateway.size).toBe(1);
  options.update((current) => ({ ...current, context: second.context }));
  TestBed.tick();
  expect(Object.values(first.listeners).every((listeners) => listeners.size === 0)).toBe(true);
  expect(second.listeners.gateway.size).toBe(1);
  expect(view.controls().connected).toBe(true);
  second.snapshot.phase = "offline";
  second.publish("gateway");
  expect(view.controls().connected).toBe(false);
  injector.destroy();
  expect(Object.values(second.listeners).every((listeners) => listeners.size === 0)).toBe(true);
});

it("reserves the place of the buttons until the defaults of the agent are known", async () => {
  const models = Promise.withResolvers<{ models: ModelCatalogEntry[] }>();
  const fixture = contextWith(models.promise);
  fixture.agents.state = { agentsList: null, agentsLoading: true };
  const { control, options, view } = mount(fixture);
  expect(view.initialDefaultsPending()).toBe(true);
  options.update((current) => ({ ...current, showEffort: false }));
  expect(view.initialDefaultsPending()).toBe(false);

  const agent = agentRow();
  fixture.agents.state = { agentsList: {}, agentsLoading: false };
  options.set({ agent, agentId: "main", context: fixture.context, sending: false });
  control.load(fixture.context, "main", true, { agent });
  fixture.publish("agents");
  expect(view.initialDefaultsPending()).toBe(true);
  models.resolve({ models: [] });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(view.initialDefaultsPending()).toBe(false);
  });
});
