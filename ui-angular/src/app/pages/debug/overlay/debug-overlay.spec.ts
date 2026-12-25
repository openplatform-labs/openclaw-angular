import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { EventLogEntry } from "@ui/api/event-log.ts";
import { persistLazyShellAction, readLazyShellAction } from "@ui/app/lazy-shell-action.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { DEBUG_OVERLAY_REQUEST_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { i18n } from "@ui/i18n/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import {
  gatewayClient,
  mockDocumentVisibility,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { requireElementTag } from "../../../shell/frame/shell-elements";
import { DebugOverlay } from "./debug-overlay";
import type { DebugOverlayElement } from "./debug-overlay.element";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

@Component({ imports: [DebugOverlay], template: "<openclaw-debug-overlay />" })
class Shell {}

const GB = 1_073_741_824;
const disk = (available: number, total = 1000, path = "/") => ({
  path,
  totalBytes: total * GB,
  availableBytes: available * GB,
});
const text = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();
const LANES = {
  ts: 1,
  lanes: [
    {
      lane: "main",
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

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", createStorageMock());
  vi.stubGlobal("sessionStorage", createStorageMock());
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), {
      media,
      matches: media === "(prefers-reduced-motion: reduce)",
    }),
  );
  await i18n.setLocale("en");
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

async function mount(
  responses: {
    info?: () => unknown;
    runs?: () => unknown;
    lanes?: () => unknown;
    scopes?: readonly string[];
    phase?: ApplicationGatewaySnapshot["phase"];
    events?: readonly EventLogEntry[];
  } = {},
) {
  const { info, runs, lanes, scopes, phase = "connected", events = [] } = responses;
  const request = vi.fn<RequestHandler>(async (method) => {
    switch (method) {
      case "system.info":
        return info?.() ?? { eventLoop: { cpuCoreRatio: 0.1 } };
      case "sessions.list":
        return runs?.() ?? { sessions: [] };
      case "diagnostics.lanes":
        return lanes?.() ?? LANES;
      default:
        throw new Error(`Unexpected method: ${method}`);
    }
  });
  const { gateway, publish } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      phase,
      client: phase === "connected" ? gatewayClient(request) : null,
      hello: gatewayHelloForMethods(["system.info"], scopes),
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
  // SAFETY: the overlay reads nothing else of the context.
  const context = { gateway } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const opener = document.createElement("button");
  document.body.append(opener);
  const fixture = TestBed.createComponent(Shell);
  document.body.append(fixture.nativeElement);
  const overlay = document.querySelector<DebugOverlayElement>("openclaw-debug-overlay")!;
  const step = async (ms = 10_000) => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  };
  const settle = async () => {
    await vi.dynamicImportSettled();
    await step(0);
  };
  await settle();
  const query = (selector: string) => overlay.querySelector<HTMLElement>(selector);
  const button = (label: string) =>
    overlay.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  return {
    overlay,
    opener,
    request,
    fixture,
    listeners,
    query,
    button,
    step,
    settle,
    text: (selector: string) => text(query(selector)),
    count: (selector: string) => overlay.querySelectorAll(selector).length,
    /** The points of the line, one for each sample. */
    points: (selector: string) =>
      query(`${selector} polyline`)?.getAttribute("points")?.split(" ").length ?? 0,
    section: (title: string) =>
      [...overlay.querySelectorAll(".debug-overlay__section")].find(
        (candidate) => text(candidate.querySelector("h3")) === title,
      ),
    async open(mode: "expanded" | "minimized" = "expanded") {
      overlay.open(mode);
      await settle();
      await settle();
    },
    async press(label: string) {
      button(label).click();
      await settle();
    },
    reads: () =>
      ["sessions.list", "diagnostics.lanes", "system.info"].map(
        (method) => request.mock.calls.filter(([called]) => called === method).length,
      ),
    publish: (patch: Partial<ApplicationGatewaySnapshot>) =>
      publish({ ...gateway.snapshot, ...patch }),
    log(entries: readonly EventLogEntry[]) {
      log = entries;
      listeners.forEach((listener) => listener(entries));
      TestBed.tick();
    },
  };
}

const escape = (target: EventTarget = document.body) => {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  TestBed.tick();
  return event;
};

describe("the window", () => {
  it("is the element that the shell expects, and shows nothing until it is opened", async () => {
    const { overlay, query, open, request, section } = await mount();
    expect(() => requireElementTag("debugOverlay", overlay)).not.toThrow();
    expect(query("aside")).toBeNull();
    expect(request).not.toHaveBeenCalled();
    await open();
    expect(query("aside")?.getAttribute("aria-label")).toBe("System busyness");
    expect(section("Lanes")?.querySelectorAll("tbody td")).toHaveLength(4);
    expect(section("Lanes")?.querySelector(".command-lane-row--saturated")).not.toBeNull();
  });

  it("toggles, and gives the focus back to what opened it", async () => {
    const { overlay, query, opener, button, settle } = await mount();
    opener.focus();
    overlay.toggle();
    await settle();
    button("Close").focus();
    button("Close").click();
    await settle();
    expect(query("aside")).toBeNull();
    expect(document.activeElement).toBe(opener);

    overlay.toggle();
    await settle();
    overlay.toggle();
    await settle();
    expect(query("aside")).toBeNull();
  });

  it("closes the large window with Escape from everywhere, the small one from inside", async () => {
    const { query, open, press } = await mount();
    await open();
    expect(escape().defaultPrevented).toBe(true);
    expect(query("aside")).toBeNull();
    expect(escape().defaultPrevented).toBe(false);

    await open();
    await press("Minimize system busyness");
    expect(query("aside")?.classList.contains("debug-overlay--minimized")).toBe(true);
    expect(escape().defaultPrevented).toBe(false);
    expect(query("aside")).not.toBeNull();
    expect(escape(query("header")!).defaultPrevented).toBe(true);
    expect(query("aside")).toBeNull();
  });

  it("is opened again after a reload that comes before its code", async () => {
    const { overlay, query, open } = await mount();
    overlay.open("expanded");
    expect(readLazyShellAction()).toEqual({ eventType: DEBUG_OVERLAY_REQUEST_EVENT });
    overlay.toggle();
    expect(readLazyShellAction()).toBeNull();
    await open();
    expect(query("openclaw-debug-overlay-content")).not.toBeNull();
    expect(readLazyShellAction()).toBeNull();
    // Another part of the shell waits for its code: that is not to be forgotten.
    persistLazyShellAction({ eventType: "openclaw:approvals-open" });
    overlay.toggle();
    expect(readLazyShellAction()).toEqual({ eventType: "openclaw:approvals-open" });
  });
});

describe("the readings", () => {
  it("keeps the other sections up to date while one read takes long", async () => {
    const held = Promise.withResolvers<unknown>();
    let runReads = 0;
    let cpuCoreRatio = 0.1;
    const {
      text: shown,
      points,
      step,
      open,
      reads,
    } = await mount({
      info: () => ({ eventLoop: { cpuCoreRatio } }),
      runs: () => ((runReads += 1) === 1 ? { sessions: [] } : held.promise),
    });
    await open();
    expect(shown(".debug-overlay__count")).toContain("0 working");
    expect(shown(".gateway-vital--cpu")).toContain("0.10 cores");
    for (cpuCoreRatio of [0.2, 0.3, 0.4]) {
      await step();
      expect(shown(".gateway-vital--cpu")).toContain(`${cpuCoreRatio.toFixed(2)} cores`);
    }
    expect(reads()).toEqual([2, 4, 4]);
    expect(points(".gateway-vital--cpu")).toBe(4);
    held.resolve({ sessions: [] });
  });

  it("waits while the document is hidden, and catches up once", async () => {
    const setVisibility = mockDocumentVisibility("hidden");
    const { overlay, step, open, reads, request } = await mount();
    await open();
    await step(30_000);
    expect(request).not.toHaveBeenCalled();
    setVisibility("visible");
    await step(0);
    expect(reads()).toEqual([1, 1, 1]);
    await step();
    expect(reads()).toEqual([2, 2, 2]);
    setVisibility("hidden");
    await step(30_000);
    expect(reads()).toEqual([2, 2, 2]);
    setVisibility("visible");
    await step(0);
    expect(reads()).toEqual([3, 3, 3]);
    overlay.toggle();
    TestBed.tick();
    setVisibility("hidden");
    setVisibility("visible");
    await step(30_000);
    expect(reads()).toEqual([3, 3, 3]);
  });

  it("draws the status, and keeps the history of each disk", async () => {
    const archive = (available: number) => disk(available, 500, "/Volumes/Archive");
    const sample = (disks?: ReturnType<typeof disk>[], uptimeMs?: number) => ({
      eventLoop: { cpuCoreRatio: 1.2, delayP99Ms: 12, delayMaxMs: 87 },
      processMemory: { rssBytes: 402 * 1_048_576, heapUsedBytes: 100 * 1_048_576 },
      disks,
      uptimeMs,
    });
    let info = sample([disk(699), archive(298)], 60_000);
    let failing = false;
    const view = await mount({
      info: () => {
        if (failing) throw new Error("system info unavailable");
        return info;
      },
    });
    const { overlay, query, text: shown, count, points, step, open, settle, section } = view;
    await open();
    expect(shown(".gateway-vital--cpu")).toContain("1.20 cores");
    const tile = (path: string) => `.gateway-vital--disk[title="${path}"]`;
    const root = query(tile("/"));
    expect(shown(".debug-overlay__vitals-footer")).toBe("Uptime 1m");

    info = sample([archive(296), disk(698)], 60_000);
    await step();
    expect(shown(".gateway-vital--memory")).toContain("402 MB");
    expect(shown(".gateway-vital--memory")).toContain("heap 100 MB");
    expect(shown(".gateway-vital--delay")).toContain("12ms");
    expect(shown(".gateway-vital--delay")).toContain("max 87ms");
    expect(shown(tile("/"))).toContain("698 GB free");
    expect(shown(tile("/"))).toContain("1000 GB total");
    expect(shown(`${tile("/Volumes/Archive")} .label`)).toBe("Disk /Volumes/Archive");
    expect(shown(tile("/Volumes/Archive"))).toContain("296 GB free");
    expect(query(tile("/"))).toBe(root);
    expect(points(tile("/"))).toBe(2);
    expect(points(tile("/Volumes/Archive"))).toBe(2);

    overlay.toggle();
    overlay.toggle();
    await settle();
    expect(query("polyline")).toBeNull();
    expect(shown(".debug-overlay__vitals-footer")).toBe("Uptime 1m");

    info = sample([disk(697)], 0);
    await step();
    expect(count(".gateway-vital--disk")).toBe(1);
    expect(points(tile("/"))).toBe(2);
    info = sample([disk(696), archive(292)], 0);
    await step();
    expect(points(tile("/"))).toBe(3);
    // It was away, so its line starts again.
    expect(points(tile("/Volumes/Archive"))).toBe(0);

    for (const disks of [[], undefined]) {
      info = sample(disks, disks ? 0 : undefined);
      await step();
      expect(count(".gateway-vital")).toBe(3);
      expect(shown(".debug-overlay__vitals-footer")).toBe(disks ? "Uptime 0ms" : undefined);
    }
    failing = true;
    await step();
    expect(count(".gateway-vital")).toBe(0);
    expect(text(section("Event loop / status"))).toContain("Unavailable");
    failing = false;
    info = sample([disk(696), archive(292)], 0);
    await step();
    expect(count(".gateway-vital")).toBe(5);
  });

  it("keeps ninety samples in the small window, which reads the status alone", async () => {
    let value = 0;
    const {
      text: shown,
      points,
      step,
      open,
      reads,
    } = await mount({
      info: () => ({ eventLoop: { cpuCoreRatio: (value += 1) } }),
    });
    await open("minimized");
    expect(shown(".gateway-vital--ping")).toContain("0 ms");
    for (let index = 0; index < 90; index += 1) await step();
    expect(reads()).toEqual([0, 0, 91]);
    expect(shown(".gateway-vital--cpu")).toContain("91.00 cores");
    expect(points(".gateway-vital--cpu")).toBe(90);
  });

  it.each(["the same gateway connects again", "another client takes over", "it is opened again"])(
    "drops what was read, and what is still on its way, when %s",
    async (transition) => {
      const pending = Promise.withResolvers<unknown>();
      const replacement = Promise.withResolvers<unknown>();
      let answer: unknown = { disks: [disk(700)] };
      const view = await mount({ info: () => answer });
      const { overlay, query, text: shown, points, step, open, settle, press, publish } = view;
      await open();
      expect(view.listeners.size).toBe(1);
      await step();
      expect(points(".gateway-vital--disk")).toBe(2);

      answer = pending.promise;
      await step();
      expect(shown(".gateway-vital--disk")).toContain("700 GB free");
      expect(query("app-debug-overlay-section-loading")).toBeNull();
      answer = replacement.promise;
      if (transition === "the same gateway connects again") {
        publish({ phase: "reconnecting" });
        TestBed.tick();
        expect(query(".gateway-vital--disk")).toBeNull();
        expect(view.listeners.size).toBe(0);
        publish({ phase: "connected", hello: gatewayHelloForMethods(["system.info"]) });
      } else if (transition === "another client takes over") {
        publish({ client: gatewayClient(view.request) });
      } else {
        overlay.toggle();
        overlay.toggle();
      }
      await settle();
      expect(query(".gateway-vital")).toBeNull();
      expect(query("app-debug-overlay-section-loading")).not.toBeNull();
      pending.resolve({ disks: [disk(700)] });
      await step(0);
      expect(query(".gateway-vital")).toBeNull();

      answer = { disks: [disk(200)] };
      replacement.resolve(answer);
      await step(0);
      expect(shown(".gateway-vital--disk")).toContain("200 GB free");
      expect(points(".gateway-vital--disk")).toBe(0);
      await step();
      expect(points(".gateway-vital--disk")).toBe(2);
      await press("Minimize system busyness");
      expect(view.listeners.size).toBe(0);
      await press("Expand system busyness");
      expect(view.listeners.size).toBe(1);
      view.fixture.destroy();
      expect(view.listeners.size).toBe(0);
      const { length } = view.request.mock.calls;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(view.request).toHaveBeenCalledTimes(length);
    },
  );

  it("says what a connection may not read, and leaves the small window idle", async () => {
    const {
      text: shown,
      open,
      press,
      request,
      section,
      step,
    } = await mount({
      scopes: ["operator.sessions.read"],
    });
    await open();
    expect(text(section("Event loop / status"))).toContain("Unavailable");
    expect(text(section("Lanes"))).toContain("Unavailable");
    expect(text(section("Working sessions"))).toContain("0 working");
    expect(request.mock.calls.map(([method]) => method)).toEqual(["sessions.list"]);
    await press("Minimize system busyness");
    await step(30_000);
    expect(request).toHaveBeenCalledOnce();
    expect(shown(".debug-overlay__compact-loading")).toBe("Unavailable");
  });

  it("lists the runs and the latest events", async () => {
    const events = Array.from({ length: 10 }, (_, index) => ({
      ts: Date.now(),
      event: `event-${index}`,
    }));
    const { open, section, log, step } = await mount({
      events,
      runs: () => ({
        sessions: [{ key: "agent:main:main", sessionId: "a".repeat(40) }, { key: "agent:main:b" }],
        totalCount: 5,
        hasMore: true,
      }),
    });
    await open();
    const runs = section("Working sessions");
    expect(text(runs)).toContain("5 working");
    expect(text(runs)).toContain("Showing 2 of 5");
    const rows = [...(runs?.querySelectorAll("li") ?? [])];
    expect(rows.map((row) => [row.title.length, text(row)?.length])).toEqual([
      [40, 32],
      [12, 12],
    ]);
    const names = () => [...(section("Events")?.querySelectorAll("li") ?? [])].map(text);
    expect(names()).toHaveLength(8);
    log([{ ts: Date.now(), event: "newest" }, ...events]);
    await step(0);
    expect(names()[0]).toContain("newest");
  });
});
