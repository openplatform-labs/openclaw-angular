import { TestBed } from "@angular/core/testing";
import { GatewayBrowserClient, type GatewayEventListener } from "@ui/api/gateway.ts";
import type {
  ChannelsStatusSnapshot,
  CronJob,
  CronJobsListResult,
  CronRunLogEntry,
} from "@ui/api/types.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  createGatewayMetadataObserver,
  notifyGatewayObservers,
} from "@ui/app/gateway-observers.ts";
import { invalidateChatMetadataStore } from "@ui/lib/chat/chat-metadata-cache.ts";
import { expect, vi } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { ToastService } from "../../../../core/toasts/toast.service";
import type { CronContext } from "../cron-context";
import { createCronPage } from "../cron-page-state";
import { buildCronPageView } from "../cron-view";

/** Test support only. */
export type RequestStub = (method: string, params?: unknown, options?: unknown) => unknown;

export function cronClient(request: RequestStub): GatewayBrowserClient {
  const client = new GatewayBrowserClient({ url: "ws://test.invalid" });
  const fixed = (key: string, value: unknown) =>
    Object.defineProperty(client, key, { configurable: true, value });
  fixed("recoveryScope", "test-recovery-scope");
  fixed("recoveryScopeReady", true);
  fixed("connectSent", Promise.resolve(true));
  fixed("request", async (...args: Parameters<RequestStub>) => request(...args));
  return client;
}

export function operatorHello(scopes: string[]): NonNullable<ApplicationGatewaySnapshot["hello"]> {
  return {
    type: "hello-ok",
    protocol: 4,
    features: { events: ["cron.inventory.changed"] },
    auth: { role: "operator", scopes },
  };
}

export type CronGateway = ReturnType<typeof createCronGateway>;

export function createCronGateway(client: GatewayBrowserClient, connected = true) {
  invalidateChatMetadataStore(client);
  const offline: ApplicationGatewaySnapshot = {
    client: null,
    phase: "stopped",
    offlineStable: false,
    hello: null,
    canvasPluginSurfaceUrl: null,
    assistantAgentId: null,
    sessionKey: "",
    lastError: null,
    lastErrorCode: null,
  };
  let snapshot: ApplicationGatewaySnapshot = {
    ...offline,
    client,
    phase: connected ? "connected" : "stopped",
    hello: connected ? operatorHello(["operator.admin"]) : null,
    sessionKey: "main",
  };
  const isLatest = (candidate: ApplicationGatewaySnapshot) => candidate === snapshot;
  const metadata = createGatewayMetadataObserver(isLatest);
  metadata.synchronize(offline, snapshot);
  const listeners = new Set<(next: ApplicationGatewaySnapshot) => void>();
  const events = new Set<GatewayEventListener>();
  // Also reaches listeners that unsubscribed, as an event already being delivered would.
  const everyEventListener: GatewayEventListener[] = [];
  const store = {
    connectionRevision: 0,
    connection: { gatewayUrl: "", token: "", password: "" },
    get snapshot() {
      return snapshot;
    },
    subscribe(listener: (next: ApplicationGatewaySnapshot) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeEvents(listener: GatewayEventListener) {
      events.add(listener);
      everyEventListener.push(listener);
      return () => events.delete(listener);
    },
  };
  return {
    // SAFETY: the page reads snapshots and connection, and subscribes.
    gateway: store as unknown as ApplicationGateway,
    publish(patch: Partial<ApplicationGatewaySnapshot>) {
      const previous = snapshot;
      snapshot = { ...previous, ...patch };
      if (metadata.synchronize(previous, snapshot)) {
        notifyGatewayObservers(listeners, snapshot, "snapshot", isLatest);
      }
    },
    emit(event = "cron.inventory.changed", payload: unknown = {}) {
      const frame: Parameters<GatewayEventListener>[0] = { type: "event", event, payload };
      const publication =
        events.size > 0 && snapshot.phase === "connected"
          ? metadata.receive(frame, snapshot)
          : frame;
      if (!publication) {
        return;
      }
      if (events.size > 0 && (event === "config.changed" || event === "chat.metadata.changed")) {
        invalidateChatMetadataStore(client);
      }
      everyEventListener.forEach((listener) => listener(publication));
    },
  };
}

function createAgentSelection(selectedId: string | null, scopeId: string | null) {
  let state = { selectedId, scopeId };
  let intentRevision = 0;
  const listeners = new Set<(next: typeof state) => void>();
  const publish = (next: typeof state) => {
    intentRevision += 1;
    state = next;
    listeners.forEach((listener) => listener(state));
  };
  return {
    get intentRevision() {
      return intentRevision;
    },
    get state() {
      return state;
    },
    set: (agentId: string | null) => publish({ selectedId: agentId, scopeId: agentId }),
    /** Selecting an agent while the page shows all of them. */
    select: (agentId: string | null) => publish({ ...state, selectedId: agentId }),
    setScope: (agentId: string | null) => publish({ ...state, scopeId: agentId }),
    subscribe(listener: (next: typeof state) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function createCronContext(gateway: ApplicationGateway, scopeId: string | null = "main") {
  const subscribe = () => () => undefined;
  const agentSelection = createAgentSelection(scopeId, scopeId);
  const channels = {
    state: { channelsSnapshot: null as ChannelsStatusSnapshot | null },
    refresh: vi.fn(async () => undefined),
    subscribe,
  };
  const ensureConfig = vi.fn(async () => undefined);
  const markAutomationResultRead = vi.fn();
  const navigate = vi.fn<CronContext["navigate"]>();
  const replace = vi.fn<CronContext["replace"]>();
  const locationListeners = new Set<() => void>();
  // SAFETY: each member has what the automations page reads from it.
  const context = {
    basePath: "",
    gateway,
    agents: {
      state: {
        agentsList: { defaultId: "main", agents: [{ id: "main" }] },
        agentsLoading: false,
        agentsError: null,
      },
      ensureList: vi.fn(async () => undefined),
      subscribe,
    },
    agentSelection,
    runtimeConfig: { state: { configSnapshot: null }, ensureLoaded: ensureConfig, subscribe },
    sessions: {},
    channels: () => channels,
    resultReader: { markAutomationResultRead },
    navigate,
    replace,
    onLocationChange: (listener: () => void) => {
      locationListeners.add(listener);
      return () => locationListeners.delete(listener);
    },
  } as unknown as CronContext;
  return {
    context,
    agentSelection,
    channels,
    ensureConfig,
    markAutomationResultRead,
    navigate,
    replace,
    changeLocation: () => locationListeners.forEach((listener) => listener()),
  };
}

export function mountCronPage(
  source: GatewayBrowserClient | RequestStub,
  options: {
    scopeId?: string | null;
    gateway?: CronGateway;
    context?: (context: CronContext) => CronContext;
  } = {},
) {
  const client = typeof source === "function" ? cronClient(source) : source;
  const gateway = options.gateway ?? createCronGateway(client);
  const fixture = createCronContext(gateway.gateway, options.scopeId);
  let context = options.context?.(fixture.context) ?? fixture.context;
  const host = document.createElement("section");
  document.body.append(host);
  const injector = createPageInjector();
  const confirm = vi.spyOn(TestBed.inject(DialogService), "confirm").mockResolvedValue(true);
  const toast = vi.spyOn(TestBed.inject(ToastService), "show").mockReturnValue(true);
  const page = injector.runInContext(() =>
    createCronPage(
      () => context,
      () => host,
    ),
  );
  let search = "";
  const route = (next: string) => {
    search = next;
    page.setRouteSearch(next);
  };
  fixture.navigate.mockImplementation((_id, target) => route(target?.search ?? ""));
  fixture.replace.mockImplementation((_id, target) => route(target?.search ?? ""));
  TestBed.tick();
  return {
    ...fixture,
    client,
    gateway,
    host,
    confirm,
    toast,
    page,
    /** The raw state, read as the page's own code reads it. */
    get cron() {
      return page.cron();
    },
    get view() {
      return buildCronPageView(page);
    },
    get models() {
      return (page.cronModelCatalog()?.models ?? []).map(
        (entry) => `${entry.provider}/${entry.id}`,
      );
    },
    get search() {
      return search;
    },
    route,
    replaceContext(next: CronContext) {
      context = next;
      page.publish();
    },
    destroy() {
      injector.destroy();
      host.remove();
    },
  };
}

export const SHARED_OWNER = "gateway-owner";

export function viewerProfile(id: string) {
  return { id, identity: { type: "profile" as const, id } };
}

/** Signed in as a person, with the job list already loaded. */
export async function mountCronOwner(
  request: ReturnType<typeof cronRpc>,
  viewer: string,
  jobCount: number,
  scopes = ["operator.write"],
) {
  const client = cronClient(request);
  const gateway = createCronGateway(client);
  gateway.publish({ hello: operatorHello(scopes), selfUser: viewerProfile(viewer) });
  const mounted = mountCronPage(client, { gateway });
  await waitFor(() => expect(mounted.view.jobs).toHaveLength(jobCount));
  await settle();
  return mounted;
}

export function cronJobMissing(jobId: string): Error {
  return Object.assign(new Error("Unavailable"), {
    details: { code: "CRON_JOB_NOT_FOUND", jobId },
  });
}

export function cronJobChanged(): Error {
  return Object.assign(new Error("Changed"), { details: { code: "CRON_JOB_CHANGED" } });
}

export async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  TestBed.tick();
}

export async function waitFor(assertion: () => void): Promise<void> {
  await vi.waitFor(() => {
    TestBed.tick();
    assertion();
  });
}

export function createCronJob(id: string, overrides: Partial<CronJob> = {}): CronJob {
  return {
    id,
    name: "Daily ping",
    enabled: true,
    createdAtMs: 0,
    updatedAtMs: 0,
    schedule: { kind: "cron", expr: "0 9 * * *" },
    sessionTarget: "main",
    wakeMode: "next-heartbeat",
    payload: { kind: "systemEvent", text: "ping" },
    state: {},
    ...overrides,
  };
}

export function scheduledJob(id: string, overrides: Partial<CronJob> = {}): CronJob {
  return createCronJob(id, {
    name: "Nightly digest",
    schedule: { kind: "every", everyMs: 60_000 },
    sessionTarget: "isolated",
    wakeMode: "now",
    payload: { kind: "agentTurn", message: "digest" },
    ...overrides,
  });
}

export function cronRun(overrides: Partial<CronRunLogEntry> = {}): CronRunLogEntry {
  return { ts: 1, jobId: "job-1", action: "finished", status: "ok", ...overrides };
}

export function runsResponse(entries: CronRunLogEntry[] = []) {
  return { entries, total: entries.length, offset: 0, hasMore: false };
}

export function listResponse(jobs: CronJob[]): CronJobsListResult {
  return {
    jobs: jobs.map((job) => ({
      ...job,
      configRevision: job.configRevision ?? `config-revision-${job.id}`,
    })),
    snapshotRevision: "cron-page-fixture",
    total: jobs.length,
    offset: 0,
    limit: 200,
    hasMore: false,
    nextOffset: null,
  };
}

const DEFAULTS: Record<string, () => unknown> = {
  "cron.status": () => ({ enabled: true, jobs: 0, triggersEnabled: true }),
  "cron.listSuspended": () => ({ jobs: [] }),
  "cron.list": () => listResponse([]),
  "cron.runs": () => runsResponse(),
  "models.list": () => ({ models: [] }),
  "users.list": () => ({ profiles: [] }),
};

export function cronRpc(handlers: Record<string, (params: unknown) => unknown> = {}) {
  return vi.fn(async (method: string, params?: unknown, _options?: unknown) => {
    const handler = Object.hasOwn(handlers, method) ? handlers[method] : DEFAULTS[method];
    return handler ? handler(params) : {};
  });
}

type Recorded = { mock: { calls: readonly (readonly unknown[])[] } };

export function callsFor(request: Recorded, method: string) {
  return request.mock.calls.filter(([called]) => called === method);
}

export function expectCalls(request: Recorded, methods: readonly string[], count: number) {
  for (const method of methods) {
    expect(callsFor(request, method), method).toHaveLength(count);
  }
}

export function catalogModel(id: string) {
  return { id, provider: "fixture", name: id };
}

export function controlVisibility(initial: DocumentVisibilityState = "visible") {
  let value = initial;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => value);
  return (next: DocumentVisibilityState) => {
    value = next;
    document.dispatchEvent(new Event("visibilitychange"));
  };
}
