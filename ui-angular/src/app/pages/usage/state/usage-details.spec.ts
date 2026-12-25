import { Component, ElementRef, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { UsageJsonExport, UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import { ToastService } from "../../../core/toasts/toast.service";
import {
  captureDownloads,
  createUsageFixture,
  focusDocument,
  usageResult,
  usageTotals,
  type UsageFixture,
  type UsageHandler,
  type UsageParams,
} from "./testing/usage-fixture";
import type { UsagePageStore } from "./usage-page.store";

let fixture: UsageFixture;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-07T12:00:00Z"));
  focusDocument();
});

afterEach(() => {
  fixture?.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const settle = (milliseconds = 0) => vi.advanceTimersByTimeAsync(milliseconds);
const suspending = () =>
  new GatewayRequestError({
    code: "UNAVAILABLE",
    message: "Gateway is suspending",
    retryable: true,
    details: { reason: "gateway-suspending", phase: "draining" },
  });
const contextWeight = (name: string): NonNullable<UsageSessionEntry["contextWeight"]> => ({
  source: "run",
  generatedAt: 1,
  systemPrompt: { chars: 80, projectContextChars: 20, nonProjectContextChars: 60 },
  skills: { promptChars: 10, entries: [{ name, blockChars: 10 }] },
  tools: { listChars: 0, schemaChars: 0, entries: [] },
  injectedWorkspaceFiles: [],
});
const session = (key: string, overrides: Partial<UsageSessionEntry> = {}): UsageSessionEntry => ({
  key,
  agentId: "main",
  usage: usageTotals(100, 1),
  ...overrides,
});

type Answers = {
  overview: () => unknown;
  context?: (params: UsageParams) => unknown;
  timeSeries?: (params: UsageParams) => unknown;
  logs?: (params: UsageParams) => unknown;
};

async function open(answers: Answers): Promise<UsagePageStore> {
  const handle: UsageHandler = (method, params) => {
    switch (method) {
      case "sessions.usage":
        return params["key"] && answers.context ? answers.context(params) : answers.overview();
      case "sessions.usage.timeseries":
        return answers.timeSeries?.(params) ?? { points: [] };
      case "sessions.usage.logs":
        return answers.logs?.(params) ?? { logs: [] };
      default:
        return { updatedAt: 1, providers: [] };
    }
  };
  fixture = createUsageFixture(handle);
  const store = fixture.mount();
  await settle();
  return store;
}

const log = (content: string) => ({ logs: [{ timestamp: 1, role: "user", content }] });
const points = (count: number) => ({
  points: Array.from({ length: count }, () => ({ timestamp: 1 })),
});
const detailCalls = () => [
  ...fixture.calls("sessions.usage.timeseries"),
  ...fixture.calls("sessions.usage.logs"),
];

it("loads the three details of a single selection and nothing for a comparison", async () => {
  const keys = ["agent:main:a", "agent:main:b", "agent:main:c"];
  const store = await open({
    overview: () => usageResult(keys.map((key) => session(key))),
    context: ({ key }) =>
      usageResult([session(String(key), { contextWeight: contextWeight("skill") })]),
    logs: ({ key }) => log(String(key)),
  });
  expect(store.report.detailSession()).toBeNull();
  store.selectSession("agent:main:a", false, keys);
  expect(store.contextPending()).toBe(true);
  expect(store.timeSeriesPending()).toBe(true);
  await settle();
  expect(store.report.detailSession()?.key).toBe("agent:main:a");
  expect(store.contextWeight()).toEqual(contextWeight("skill"));
  expect(store.sessionLogs()?.[0]?.content).toBe("agent:main:a");
  expect([store.contextPending(), store.timeSeriesPending(), store.sessionLogsPending()]).toEqual([
    false,
    false,
    false,
  ]);
  expect(fixture.calls("sessions.usage.logs")[0]?.params).toEqual({
    key: "agent:main:a",
    limit: 1000,
  });

  store.selectSession("agent:main:c", true, keys);
  await settle();
  expect(store.filters().selectedSessions).toEqual(keys);
  expect(store.report.detailSession()).toBeNull();
  expect(store.sessionLogs()).toBeNull();
  expect(detailCalls()).toHaveLength(2);

  store.selectSession("agent:main:b", false, keys);
  store.selectSession("agent:main:b", false, keys);
  await settle();
  expect(store.filters().selectedSessions).toEqual([]);
  expect(store.selectedSession()).toBeNull();
});

it("aborts a replaced selection and fences its late replies", async () => {
  const keys = ["agent:main:a", "agent:main:b"];
  const first = Promise.withResolvers<unknown>();
  const store = await open({
    overview: () => usageResult(keys.map((key) => session(key))),
    logs: ({ key }) => (key === keys[0] ? first.promise : log("second")),
  });
  store.selectSession("agent:main:a", false, keys);
  const [retired] = fixture.calls("sessions.usage.logs");
  expect(retired?.signal?.aborted).toBe(false);
  store.selectSession("agent:main:b", false, keys);
  expect(retired?.signal?.aborted).toBe(true);
  await settle();
  first.resolve(log("first"));
  await settle();
  expect(store.sessionLogs()?.[0]?.content).toBe("second");
  store.clearSessions();
  expect(store.sessionLogs()).toBeNull();
});

it("keeps accepted details while a refresh waits, fails and is repeated", async () => {
  let held: PromiseWithResolvers<unknown> | undefined;
  const store = await open({
    overview: () => usageResult([session("agent:main:a")]),
    context: () =>
      held?.promise ??
      usageResult([session("agent:main:a", { contextWeight: contextWeight("accepted") })]),
    timeSeries: () => held?.promise ?? points(2),
    logs: () => held?.promise ?? log("accepted"),
  });
  store.selectSession("agent:main:a", false, []);
  await settle();
  const series = store.timeSeries();
  held = Promise.withResolvers<unknown>();
  const failing = held;
  void store.refresh();
  await settle();
  expect(store.sessionLogsPending()).toBe(true);
  expect(store.timeSeries()).toBe(series);
  failing.reject(new Error("Refresh unavailable"));
  await settle();
  const failed = { error: "Refresh unavailable", hasLoaded: true, stale: true };
  expect(store.timeSeriesStatus()).toMatchObject(failed);
  expect(store.sessionLogsStatus()).toMatchObject(failed);
  expect(store.contextStatus()).toMatchObject(failed);
  expect(store.sessionLogs()?.[0]?.content).toBe("accepted");
  held = undefined;
  await store.refresh();
  await settle();
  expect(store.sessionLogsStatus()).toMatchObject({ error: null, stale: false });
});

it("replaces the timeline and its range when the selected days change", async () => {
  const day = "2026-08-06";
  const store = await open({
    overview: () => usageResult([session("agent:main:a")]),
    timeSeries: (params) => points(params["selectedDays"] ? 1 : 4),
  });
  store.changeScope({ timeZone: "utc" });
  await settle();
  store.selectSession("agent:main:a", false, []);
  await settle();
  const series = store.timeSeries();
  store.selectTimeSeriesRange(series, 1, 2);
  expect(store.detailView()).toMatchObject({ timeSeriesCursorStart: 1, timeSeriesCursorEnd: 2 });
  store.selectDay(day, false, [day]);
  expect(store.timeSeries()).toBeNull();
  expect(store.detailView().timeSeriesCursorStart).toBeNull();
  await settle();
  expect(fixture.calls("sessions.usage.timeseries").at(-1)?.params).toMatchObject({
    key: "agent:main:a",
    selectedDays: [day],
    mode: "utc",
  });
  expect(store.timeSeries()?.points).toHaveLength(1);
  store.selectTimeSeriesRange(series, 3, 4);
  expect(store.detailView().timeSeriesCursorStart).toBeNull();
});

it.each(["owner", "instance"] as const)(
  "retires details when the selected key belongs to a new %s",
  async (replaced) => {
    let row = session("global", { sessionId: "first" });
    let available = true;
    const detail = <T>(value: T) => {
      if (!available) {
        throw new Error("Replacement unavailable");
      }
      return value;
    };
    const store = await open({
      overview: () => usageResult([row]),
      timeSeries: () => detail(points(1)),
      logs: () => detail(log("first")),
    });
    store.selectSession("global", false, []);
    await settle();
    expect(store.sessionLogs()?.[0]?.content).toBe("first");
    available = false;
    row = { ...row, ...(replaced === "owner" ? { agentId: "opus" } : { sessionId: "second" }) };
    await settle(1);
    fixture.publishUsage(1);
    await settle();
    expect(store.filters().selectedSessions).toEqual(["global"]);
    expect(store.sessionLogs()).toBeNull();
    expect(store.timeSeriesStatus()).toMatchObject({
      error: "Replacement unavailable",
      hasLoaded: false,
    });
    expect(fixture.calls("sessions.usage.logs").at(-1)?.params).toEqual({
      key: "global",
      agentId: row.agentId,
      limit: 1000,
    });
  },
);

it("rejects context details of another session instance until they match", async () => {
  let instance = "retired";
  const store = await open({
    overview: () => usageResult([session("agent:main:a", { sessionId: "current" })]),
    context: () =>
      usageResult([
        session("agent:main:a", { sessionId: instance, contextWeight: contextWeight(instance) }),
      ]),
  });
  store.selectSession("agent:main:a", false, []);
  await settle();
  expect(store.contextWeight()).toBeUndefined();
  expect(store.contextStatus().error).toBe(
    "These context details are out of date. Refresh usage and try again.",
  );
  instance = "current";
  await store.refresh();
  await settle();
  expect(store.contextWeight()).toEqual(contextWeight("current"));
});

it("waits for a suspended gateway and reads details once it accepts work", async () => {
  let unavailable = true;
  const guard = <T>(value: T) => {
    if (unavailable) {
      throw suspending();
    }
    return value;
  };
  const store = await open({
    overview: () => usageResult([session("agent:main:a")]),
    timeSeries: () => guard(points(2)),
    logs: () => guard(log("recovered")),
  });
  fixture.setGateway({ suspensionPhase: "draining" });
  store.selectSession("agent:main:a", false, []);
  await settle();
  expect(store.sessionLogsStatus()).toMatchObject({ awaitingGateway: true, error: null });
  unavailable = false;
  fixture.setGateway({ suspensionPhase: "accepting" });
  fixture.setGateway({ suspensionPhase: "accepting" });
  await settle();
  expect(store.sessionLogs()?.[0]?.content).toBe("recovered");
  expect(store.timeSeries()?.points).toHaveLength(2);
  expect(fixture.calls("sessions.usage.logs")).toHaveLength(2);
});

it("reads interrupted details again after a reconnect", async () => {
  const lost = Promise.withResolvers<unknown>();
  let connected = false;
  const store = await open({
    overview: () => usageResult([session("agent:main:a")]),
    logs: () => (connected ? log("recovered") : lost.promise),
  });
  store.selectSession("agent:main:a", false, []);
  fixture.setGateway({ phase: "reconnecting" });
  expect(store.sessionLogsPending()).toBe(false);
  expect(store.sessionLogsStatus().awaitingGateway).toBe(true);
  connected = true;
  fixture.setGateway({ phase: "connected" });
  lost.reject(new Error("gateway closed"));
  await settle();
  expect(store.sessionLogs()?.[0]?.content).toBe("recovered");
  expect(store.sessionLogsStatus().error).toBeNull();
});

it("links to the selected conversation and follows the agent list", async () => {
  const roster = (scope: "global" | "per-sender") => ({
    defaultId: "main",
    mainKey: "main",
    scope,
    agents: [{ id: "main" }],
  });
  const store = await open({
    overview: () => usageResult([session("global", { agentId: "opus" })]),
  });
  fixture.setAgents(roster("per-sender"));
  store.selectSession("global", false, []);
  await settle();
  expect(store.conversationHref()).toBeNull();
  store.openConversation();
  expect(fixture.navigate).not.toHaveBeenCalled();
  fixture.setAgents(roster("global"));
  expect(store.conversationHref()).toBe("/chat/opus");
  store.openConversation();
  expect(fixture.navigate).toHaveBeenCalledWith("chat", { pathname: "/chat/opus" });
});

it("exports every row of the present selection and days", async () => {
  const files = captureDownloads();
  const days = ["2026-08-06", "2026-08-07"];
  const rows = ["a", "b", "c"].map((name) =>
    session(`agent:main:${name}`, {
      usage: {
        ...usageTotals(400, 4),
        activityDates: days,
        dailyBreakdown: days.map((date, index) => ({
          ...usageTotals(100 + index * 200, 1 + index * 2),
          date,
          tokens: 100 + index * 200,
          cost: 1 + index * 2,
        })),
      },
    }),
  );
  const keys = rows.map(({ key }) => key);
  const store = await open({ overview: () => usageResult(rows) });
  store.selectSession("agent:main:a", false, keys);
  store.selectSession("agent:main:b", true, keys);
  store.selectDay("2026-08-06", false, days);
  await settle();
  expect(store.report.canExport()).toEqual({ sessionsCsv: true, dailyCsv: true, json: true });
  store.export("json");
  expect(store.exporting()).toBe(true);
  expect(store.report.canExport().json).toBe(false);
  await settle();
  expect(store.exporting()).toBe(false);
  expect(fixture.calls().at(-1)?.params).toMatchObject({
    includeContextWeight: true,
    limit: Number.MAX_SAFE_INTEGER,
  });
  expect(files[0]?.name).toBe("openclaw-usage-2026-08-07.json");
  const json = JSON.parse((await files[0]?.content.text()) ?? "") as UsageJsonExport;
  expect(json.sessions.map(({ key }) => key)).toEqual(["agent:main:a", "agent:main:b"]);
  expect(json.sessions[0]?.usage?.totalTokens).toBe(400);

  store.export("sessions-csv");
  await settle();
  const csv = (await files[1]?.content.text()) ?? "";
  expect(csv.split("\n")).toHaveLength(3);
  expect(csv.split("\n")[1]).toMatch(/,100,0,0,0,100,1,0$/);
});

@Component({ selector: "openclaw-toast-host", template: "" })
class ToastHost {
  constructor() {
    inject(ToastService).connectHost(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }
}

@Component({ selector: "app-shell", imports: [ToastHost], template: "<openclaw-toast-host />" })
class Shell {}

it.each(["disconnect", "replacement", "changed scope"] as const)(
  "scopes a failed export to its operator and query after %s",
  async (change) => {
    Object.assign(HTMLElement.prototype, { showPopover: vi.fn(), hidePopover: vi.fn() });
    const files = captureDownloads();
    const reply = Promise.withResolvers<unknown>();
    let exporting = false;
    const store = await open({
      overview: () => (exporting ? reply.promise : usageResult([session("agent:main:a")])),
    });
    const shell = TestBed.createComponent(Shell);
    shell.detectChanges();
    exporting = true;
    store.export("sessions-csv");
    exporting = false;
    if (change === "disconnect") {
      fixture.setGateway({ phase: "reconnecting" });
    } else if (change === "replacement") {
      fixture.setGateway({ client: gatewayClient(fixture.request) });
    } else {
      store.changeScope({ scope: "instance" });
    }
    reply.reject(new Error("Connection lost during export"));
    await settle();
    expect(store.exporting()).toBe(false);
    expect(files).toEqual([]);
    expect(
      TestBed.inject(ToastService)
        .entries()
        .map(({ options }) => options.message),
    ).toEqual(change === "disconnect" ? ["Export: Connection lost during export"] : []);
    shell.destroy();
  },
);

it("refuses a JSON export that no longer matches the displayed report", async () => {
  Object.assign(HTMLElement.prototype, { showPopover: vi.fn(), hidePopover: vi.fn() });
  const files = captureDownloads();
  let sessionId = "first";
  const store = await open({
    overview: () => usageResult([session("agent:main:a", { sessionId })]),
  });
  const shell = TestBed.createComponent(Shell);
  shell.detectChanges();
  sessionId = "second";
  store.export("json");
  await settle();
  expect(files).toEqual([]);
  expect(TestBed.inject(ToastService).entries()[0]?.options.message).toContain("Select Refresh");
  await store.refresh();
  store.export("json");
  await settle();
  expect(files).toHaveLength(1);
  shell.destroy();
});
