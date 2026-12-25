import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { EventLogEntry } from "@ui/api/event-log.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { createGatewayEventLog } from "@ui/app/gateway-observers.ts";
import { DEBUG_OVERLAY_REQUEST_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { CommandLaneDiagnostics } from "@ui/lib/gateway-diagnostics.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import {
  gatewayClient,
  mockDocumentVisibility,
  type RequestHandler,
} from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { DebugPage } from "./debug.page";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const METHODS = ["system.info", "manual.first", "manual.latest"];

function diagnosticResponse(method: string, marker: string): unknown {
  switch (method) {
    case "status":
      return { version: marker };
    case "health":
      return { marker, ok: true };
    case "models.list":
      return { models: [{ id: marker }] };
    case "last-heartbeat":
      return { source: marker };
    case "diagnostics.lanes":
      return {
        ts: 1,
        lanes: [
          {
            lane: marker,
            activeCount: 1,
            queuedCount: 2,
            maxConcurrent: 1,
            draining: false,
            generation: 0,
            blockedBy: "lane",
          },
        ],
        dynamic: null,
      };
    default:
      throw new Error(`Unexpected method: ${method}`);
  }
}

const text = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();

beforeEach(async () => {
  vi.useFakeTimers();
  await i18n.setLocale("en");
});
afterEach(() => {
  vi.useRealTimers();
});

async function tick(ms = 0) {
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(ms);
  TestBed.tick();
}

async function mount(
  options: {
    responses?: Record<string, () => unknown>;
    phase?: ApplicationGatewaySnapshot["phase"];
    scopes?: readonly string[];
    events?: readonly EventLogEntry[];
  } = {},
) {
  const { responses = {}, phase = "connected", scopes, events = [] } = options;
  let marker = "initial";
  const request = vi.fn<RequestHandler>(async (method) =>
    responses[method] ? responses[method]() : diagnosticResponse(method, marker),
  );
  const { gateway, publish } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      phase,
      client: phase === "connected" ? gatewayClient(request) : null,
      hello: gatewayHelloForMethods(METHODS, scopes),
      offlineStable: phase === "offline",
    }),
  );
  let log = events;
  const listeners = new Set<(entries: readonly EventLogEntry[]) => void>();
  Object.defineProperties(gateway, {
    eventLog: { get: () => log },
    subscribeEventLog: {
      value: (listener: (entries: readonly EventLogEntry[]) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  });
  const settingsAgentSelection = createAgentSelectionCapability(
    gateway,
    { state: { agentsList: null }, subscribe: () => () => undefined },
    { load: () => "main", save: () => undefined },
  );
  // SAFETY: the page reads nothing else of the context.
  const context = { gateway, settingsAgentSelection } as unknown as ApplicationContext;
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: APPLICATION_GATEWAY, useValue: gateway },
      {
        provide: ROUTE_PAGE,
        useValue: {
          location: signal({ pathname: "/debug", search: "", hash: "" }),
          connect: (next: RoutePageSource) => (route = next),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(DebugPage);
  fixture.componentRef.setInput("routeId", "debug");
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
    settingsAgentSelection.dispose();
  });
  await tick();
  // The JSON gets its colours once the code for them is there.
  await vi.dynamicImportSettled();
  await tick();

  const query = (selector: string) => root.querySelector<HTMLElement>(selector);
  const sectionOf = (heading: string) =>
    [...root.querySelectorAll<HTMLElement>(".settings-section")].find(
      (section) => text(section.querySelector("h2")) === heading,
    )!;
  const block = (label: string) => query(`pre[aria-label="${label}"]`);
  const snapshot = (label: string) => JSON.parse(block(label)?.textContent ?? "null");
  const select = () => root.querySelector("cds-select")!;
  const choose = async (method: string) => {
    select().dispatchEvent(
      new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: method } }),
    );
    await tick();
  };
  const call = () => query("button.debug-call") as HTMLButtonElement;
  return {
    root,
    request,
    responses,
    query,
    sectionOf,
    block,
    snapshot,
    select,
    choose,
    call,
    fixture,
    listeners,
    selection: settingsAgentSelection,
    route: () => route,
    refreshButton: () => sectionOf("Snapshots").querySelector<HTMLButtonElement>("button")!,
    alert: () => sectionOf("Snapshots").querySelector<HTMLElement>('[role="alert"]'),
    mark: (value: string) => {
      marker = value;
    },
    publish: (patch: Partial<ApplicationGatewaySnapshot>) =>
      publish({ ...gateway.snapshot, ...patch }),
    log(entries: readonly EventLogEntry[]) {
      log = entries;
      listeners.forEach((listener) => listener(entries));
    },
    snapshots(expected: string, live = expected) {
      expect(["Status", "Health", "Models", "Last heartbeat"].map(snapshot)).toEqual([
        { version: expected },
        { marker: expected, ok: true },
        [{ id: expected }],
        { source: live },
      ]);
      expect(text(query(".command-lane-row"))).toContain(live);
    },
    async params(value: string) {
      const input = root.querySelector("textarea")!;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await tick();
    },
    async callMethod(method = "manual.latest") {
      await choose(method);
      call().click();
      await tick();
    },
  };
}

const calls = (request: ReturnType<typeof vi.fn<RequestHandler>>, method: string) =>
  request.mock.calls.filter(([name]) => name === method);

it("names the page with a level-one heading and shows every snapshot", async () => {
  const view = await mount();
  expect(text(view.query("h1"))).toBe("Debug");
  view.snapshots("initial");
  expect(view.block("Status")?.getAttribute("role")).toBe("group");
  expect(view.block("Status")?.tabIndex).toBe(0);
  expect(view.route()?.status()).toEqual({ kind: "ready" });
  expect(calls(view.request, "models.list")[0]?.[1]).toEqual({ agentId: "main", view: "default" });
});

it("shows the read-access denial without diagnostics calls", async () => {
  const view = await mount({ scopes: ["operator.sessions.read"] });
  await tick(3_000);
  expect(view.alert()?.textContent).toContain(
    "This connection doesn’t have read access to Gateway diagnostics. Ask the person who manages your access to grant it.",
  );
  expect(view.request).not.toHaveBeenCalled();
});

it("tolerates out-of-range event timestamps and events without a payload", async () => {
  const view = await mount({
    events: [
      { ts: 8_640_000_000_000_001, event: "gateway", payload: { message: "newest" } },
      { ts: 1, event: "tick" },
    ],
  });
  const section = view.sectionOf("Event log");
  expect(section.textContent).toContain("gateway");
  expect(section.textContent).toContain("tick");
  expect(section.querySelector("pre span")).not.toBeNull();
  expect(section.querySelectorAll("pre")).toHaveLength(1);
  expect(section.textContent).not.toContain("Invalid Date");
});

it("keeps the elements of payloads while live events come in and old ones go", async () => {
  const log = createGatewayEventLog();
  for (let index = 0; index < 250; index++) {
    log.record({ type: "event", event: "agent", payload: { message: `event ${index}` } });
  }
  const view = await mount({ events: log.entries });
  const section = view.sectionOf("Event log");
  const payloads = [...section.querySelectorAll("pre")];
  expect(payloads).toHaveLength(250);
  const token = payloads[100]!.querySelector(".hljs-string");
  expect(token).not.toBeNull();

  log.record({ type: "event", event: "agent", payload: { message: "newest" } });
  view.log(log.entries);
  await tick();
  const next = [...section.querySelectorAll("pre")];
  expect(next).toHaveLength(250);
  expect(next[0]!.textContent).toContain("newest");
  expect(next[101]).toBe(payloads[100]);
  expect(next[101]!.querySelector(".hljs-string")).toBe(token);
  expect(section.textContent).not.toContain('"event 0"');

  log.resetConnection();
  view.log(log.entries);
  await tick();
  expect(section.querySelector("pre")).toBeNull();
  expect(section.textContent).toContain("No events yet.");
  view.fixture.destroy();
  expect(view.listeners.size).toBe(0);
});

it("keeps the manual call available while snapshots load", async () => {
  const status = Promise.withResolvers<unknown>();
  const view = await mount({ responses: { status: () => status.promise } });
  expect(view.refreshButton().getAttribute("aria-busy")).toBe("true");
  expect(text(view.refreshButton())).toBe("Refresh");
  await view.choose("manual.latest");
  expect(view.call().disabled).toBe(false);
  status.resolve({});
  await tick();
  expect(view.refreshButton().getAttribute("aria-busy")).toBeNull();
});

it.each(["global", "per-session"] as const)(
  "shows %s lane capacity and saturation",
  async (scope) => {
    const perSession = scope === "per-session";
    let lane: CommandLaneDiagnostics["lanes"][number] = {
      lane: perSession ? "subagent" : "main",
      activeCount: perSession ? 16 : 2,
      queuedCount: perSession ? 0 : 3,
      maxConcurrent: perSession ? 8 : 2,
      draining: false,
      generation: 0,
      ...(perSession
        ? { concurrencyScope: "session", saturatedLaneCount: 0 }
        : { group: "interactive", groupActive: 2, groupBudget: 4, blockedBy: "lane" }),
    };
    const dynamic = perSession
      ? null
      : { laneCount: 23, activeCount: 9, queuedCount: 4, queuedLaneCount: 3 };
    const view = await mount({
      responses: { "diagnostics.lanes": () => ({ lanes: [lane], dynamic }) },
    });
    const row = view.query(".command-lane-row")!;
    const cells = (element: Element) => [...element.querySelectorAll("td")].map(text);
    expect(row.classList.contains("command-lane-row--saturated")).toBe(!perSession);
    expect(row.classList.contains("command-lane-row--queued")).toBe(!perSession);
    expect(cells(row)).toEqual(
      perSession
        ? ["subagent", "16 · 8/session", "0", "", "—"]
        : ["main", "2/2", "3", "interactive · 2/4", "lane"],
    );
    expect(row.querySelector("td")?.dataset["label"]).toBe("Lane");
    if (dynamic) {
      const sessions = view.query(".command-lane-row--dynamic")!;
      expect(cells(sessions)).toEqual(["Session lanes · 23", "9", "4", "", "—"]);
      expect(sessions.classList).toContain("command-lane-row--queued");
      return;
    }
    lane = { ...lane, saturatedLaneCount: 1 };
    view.refreshButton().click();
    await tick();
    expect(row.classList).toContain("command-lane-row--saturated");
  },
);

it.each(["reconnect", "agent", "agent with failed models"] as const)(
  "retires a pending live poll and refreshes snapshots after a %s change",
  async (change) => {
    const pending = Promise.withResolvers<void>();
    const pendingModels = Promise.withResolvers<unknown>();
    const view = await mount();
    view.snapshots("initial");
    for (const method of ["last-heartbeat", "diagnostics.lanes"]) {
      view.responses[method] = async () => {
        await pending.promise;
        return diagnosticResponse(method, "stale");
      };
    }
    await tick(3_000);
    const heldCalls = view.request.mock.calls.slice(-2);
    const heldCount = view.request.mock.calls.length;
    await tick(6_000);
    expect(view.request).toHaveBeenCalledTimes(heldCount);
    delete view.responses["last-heartbeat"];
    delete view.responses["diagnostics.lanes"];
    view.mark("current");
    const failed = change === "agent with failed models";
    if (failed) view.responses["models.list"] = () => pendingModels.promise;
    if (change === "reconnect") {
      view.publish({ phase: "reconnecting" });
      view.publish({ phase: "connected" });
    } else {
      view.selection.set("worker");
    }
    await tick();
    if (failed) {
      expect(view.snapshot("Models")).toEqual([]);
      pendingModels.reject(new Error("worker models unavailable"));
      await tick();
    }
    const expectCurrent = () => {
      if (!failed) {
        view.snapshots("current");
        return;
      }
      expect(view.snapshot("Models")).toEqual([]);
      expect(view.root.textContent).toContain("worker models unavailable");
      expect(view.root.textContent).not.toContain("stale");
    };
    expectCurrent();
    for (const call of heldCalls) expect(call[2]?.signal?.aborted).toBe(true);
    if (change !== "reconnect") {
      expect(calls(view.request, "models.list").at(-1)?.[1]).toMatchObject({ agentId: "worker" });
    }
    pending.resolve();
    await tick();
    expectCurrent();

    const count = view.request.mock.calls.length;
    view.fixture.destroy();
    await tick(6_000);
    expect(view.request).toHaveBeenCalledTimes(count);
  },
);

it("keeps a held live poll quiet and recovers without replacing snapshots or drafts", async () => {
  const pending = Promise.withResolvers<void>();
  const view = await mount();
  await view.params('{"draft":true}');
  const status = view.block("Status");
  const field = view.root.querySelector("textarea")!;
  for (const method of ["last-heartbeat", "diagnostics.lanes"]) {
    view.responses[method] = async () => {
      await pending.promise;
      throw new Error("live diagnostics unavailable");
    };
  }
  await tick(3_000);
  expect(view.refreshButton().getAttribute("aria-busy")).toBeNull();
  view.snapshots("initial");
  pending.resolve();
  await tick();
  expect(view.alert()?.textContent).toContain("live diagnostics unavailable");
  view.snapshots("initial");
  delete view.responses["last-heartbeat"];
  delete view.responses["diagnostics.lanes"];
  view.mark("recovered");
  await tick(3_000);
  expect(view.alert()).toBeNull();
  view.snapshots("initial", "recovered");
  expect(view.block("Status")).toBe(status);
  expect(view.root.querySelector("textarea")).toBe(field);
  expect(field.value).toBe('{"draft":true}');
});

it("does not poll while the page is hidden", async () => {
  const visibility = mockDocumentVisibility();
  const view = await mount();
  const count = view.request.mock.calls.length;
  visibility("hidden");
  await tick(9_000);
  expect(view.request).toHaveBeenCalledTimes(count);
  visibility("visible");
  await tick();
  expect(view.request).toHaveBeenCalledTimes(count + 2);
});

it.each(["reconnecting", "offline"] as const)("disables refresh while %s", async (phase) => {
  const view = await mount({ phase });
  expect(view.refreshButton().disabled).toBe(true);
  const section = text(view.sectionOf("Snapshots"));
  if (phase === "offline") {
    expect(section).toContain("Disconnected");
    expect(section).toContain("Reconnect to refresh diagnostics.");
  } else {
    expect(section).not.toContain("Disconnected");
  }
});

it("keeps the snapshots through a failed refresh, apart from the error of a manual call", async () => {
  const view = await mount({
    responses: {
      "manual.latest": () => {
        throw new Error("manual request failed");
      },
    },
  });
  await view.callMethod();
  expect(view.root.textContent).toContain("manual request failed");
  expect(view.alert()).toBeNull();
  view.mark("uncommitted");
  view.responses["models.list"] = () => {
    throw new Error("models.list unavailable");
  };
  view.refreshButton().click();
  await tick();
  expect(view.alert()?.textContent).toContain("models.list unavailable");
  view.snapshots("initial");
  delete view.responses["models.list"];
  view.mark("recovered");
  view.refreshButton().click();
  await tick();
  view.snapshots("recovered");
  expect(view.alert()).toBeNull();
  expect(view.root.textContent).toContain("manual request failed");
});

describe("a manual call", () => {
  it("offers the methods in order, and needs one of them and a connection", async () => {
    const view = await mount({
      responses: { "manual.latest": () => ({ result: "connected response" }) },
    });
    const options = [...view.select().querySelectorAll("cds-select-item")];
    expect(options.map(text)).toEqual(["Select a method…", ...METHODS.toSorted()]);
    expect(view.call().disabled).toBe(true);
    await view.choose("manual.latest");
    expect(view.call().disabled).toBe(false);
    view.publish({ phase: "reconnecting" });
    await tick();
    expect(view.call().disabled).toBe(true);
    expect(calls(view.request, "manual.latest")).toHaveLength(0);
    view.publish({ phase: "connected" });
    await tick();
    view.call().click();
    await tick();
    expect(view.root.textContent).toContain("connected response");
  });

  it("is sent once, also with a second click before the button is drawn", async () => {
    const pending = Promise.withResolvers<unknown>();
    const view = await mount({ responses: { "manual.latest": () => pending.promise } });
    await view.choose("manual.latest");
    view.call().click();
    view.call().click();
    expect(calls(view.request, "manual.latest")).toHaveLength(1);
    await tick();
    expect(view.call().getAttribute("aria-busy")).toBe("true");
    expect(text(view.call())).toBe("Call");
    pending.resolve({ result: "manual response" });
    await tick();
    expect(view.snapshot("manual.latest: OK")).toEqual({ result: "manual response" });
    expect(view.call().getAttribute("aria-busy")).toBeNull();
  });

  it("shows parameters that are no JSON as an error and sends nothing", async () => {
    const view = await mount();
    await view.params("{nope");
    await view.callMethod();
    expect(calls(view.request, "manual.latest")).toHaveLength(0);
    const row = view.sectionOf("Manual RPC").querySelector('[role="alert"]')!;
    expect(text(row.querySelector(".settings-row__title"))).toBe("manual.latest");
    expect(row.querySelector("pre")?.textContent).not.toBe("");
  });

  it.each(["response", "error"])("ignores a %s from before a reconnect", async (outcome) => {
    const older = Promise.withResolvers<unknown>();
    const current = Promise.withResolvers<unknown>();
    const view = await mount({
      responses: {
        "manual.first": () => older.promise,
        "manual.latest": () => current.promise,
      },
    });
    await view.callMethod("manual.first");
    view.publish({ phase: "reconnecting" });
    view.publish({ phase: "connected" });
    await view.callMethod();
    if (outcome === "error") older.reject(new Error("stale manual failure"));
    else older.resolve({ result: "stale response" });
    await tick();
    expect(view.call().getAttribute("aria-busy")).toBe("true");
    expect(view.root.textContent).not.toContain("stale");
    current.resolve({ result: "latest response" });
    await tick();
    expect(view.root.textContent).toContain("latest response");
  });

  it.each(["success", "error"] as const)(
    "forgets its %s when the client changes",
    async (outcome) => {
      const expected = `previous client ${outcome}`;
      const view = await mount({
        responses: {
          "manual.latest": () => {
            if (outcome === "error") throw new Error(expected);
            return { result: expected };
          },
        },
      });
      const section = view.sectionOf("Manual RPC");
      await view.callMethod();
      expect(section.textContent).toContain(expected);
      view.mark("replacement");
      view.publish({ client: gatewayClient(view.request) });
      await tick();
      expect(section.querySelector("pre")).toBeNull();
      view.snapshots("replacement");
    },
  );

  it.each(["response", "error"] as const)(
    "names its method on a %s while the next draft changes",
    async (outcome) => {
      const pending = Promise.withResolvers<unknown>();
      const view = await mount({
        responses: {
          "manual.first": () => pending.promise,
          "manual.latest": () => ({ result: "next response" }),
        },
      });
      const section = view.sectionOf("Manual RPC");
      await view.callMethod("manual.first");
      await view.choose("manual.latest");
      await view.params('{"next":true}');
      if (outcome === "error") pending.reject(new Error("first request failed"));
      else pending.resolve({ result: "first response" });
      await tick();
      expect(section.querySelector("pre")?.getAttribute("aria-label")).toMatch(/^manual\.first:/u);
      expect(text(section.querySelector(".outcome > .settings-row__title"))).toBe("manual.first");

      view.call().click();
      await tick();
      expect(section.querySelector("pre")?.getAttribute("aria-label")).toBe("manual.latest: OK");
      expect(section.textContent).toContain("next response");
      expect(view.request).toHaveBeenCalledWith("manual.first", {});
      expect(view.request).toHaveBeenCalledWith("manual.latest", { next: true });
    },
  );
});

it("asks the shell for the overlay", async () => {
  const view = await mount();
  const requested = vi.fn();
  window.addEventListener(DEBUG_OVERLAY_REQUEST_EVENT, requested);
  onTestFinished(() => window.removeEventListener(DEBUG_OVERLAY_REQUEST_EVENT, requested));
  const button = view.query("cds-button.debug-overlay-open")!;
  expect(button.textContent).toContain("Open overlay");
  button.click();
  expect(requested).toHaveBeenCalledOnce();
});
