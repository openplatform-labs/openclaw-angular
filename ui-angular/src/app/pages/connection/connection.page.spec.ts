import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SystemInfoResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient, GatewayHelloOk } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import { readSystemInfo } from "@ui/lib/system-info.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { deviceSystemInfo } from "@ui/test-helpers/devices-fixtures.ts";
import { missingReadScopeErrorFixture } from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import {
  gatewayClient,
  mockDocumentVisibility,
  type RequestHandler,
} from "../../core/adapters/testing/gateway-fixture";
import { DialogService } from "../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../core/dialogs/ui-dialogs";
import { NavigationService } from "../../core/routing/navigation.service";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { overlaySettled, prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { ConnectionPage } from "./connection.page";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const METHODS = ["system.info", "last-heartbeat"];
const contains = (value: string) => expect.stringContaining(value);
const excludes = (value: string) => expect.not.stringContaining(value);
const systemInfoMock = () => vi.fn<() => Promise<SystemInfoResult>>();
const pingMock = () => vi.fn<RequestHandler>(async () => null);

const gatewayActivity = {
  eventLoop: {
    utilization: 0.42,
    cpuCoreRatio: 0.24,
    delayP99Ms: 12,
    delayMaxMs: 87,
    degraded: false,
    reasons: [],
    intervalMs: 1_000,
  },
  processMemory: {
    rssBytes: 432 * 1_048_576,
    heapUsedBytes: 210 * 1_048_576,
    heapTotalBytes: 256 * 1_048_576,
  },
} satisfies Pick<SystemInfoResult, "eventLoop" | "processMemory">;
const gatewaySystemInfo = { ...deviceSystemInfo, ...gatewayActivity } satisfies SystemInfoResult;

beforeEach(() => i18n.setLocale("en"));

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset["openclawRemoteIngress"];
});

function mockClock() {
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  return (elapsed: number) => {
    now += elapsed;
  };
}

const text = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();

function client(request: RequestHandler, ping: RequestHandler = pingMock()): GatewayBrowserClient {
  return gatewayClient((method, params, options) =>
    (method === "last-heartbeat" ? ping : request)(method, params, options),
  );
}

function source(
  request: RequestHandler = async () => deviceSystemInfo,
  ping?: RequestHandler,
  snapshot: Partial<ApplicationGatewaySnapshot> = {},
) {
  const { gateway, publish } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: client(request, ping),
      phase: "connected",
      hello: gatewayHelloForMethods(METHODS),
      sessionKey: "main",
      ...snapshot,
    }),
  );
  return {
    gateway,
    publish(patch: Partial<ApplicationGatewaySnapshot>) {
      publish({ ...gateway.snapshot, ...patch });
      TestBed.tick();
    },
  };
}

function mount(gateway: ApplicationGateway) {
  const confirm = vi.fn(async () => true);
  const location = signal({ pathname: "/settings/connection", search: "", hash: "" });
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      provideUiDialogs(),
      { provide: DialogService, useValue: { confirm } },
      { provide: NavigationService, useValue: { location } },
      // SAFETY: the page reads nothing else of the context.
      { provide: APPLICATION_CONTEXT, useValue: { gateway } as unknown as ApplicationContext },
      {
        provide: ROUTE_PAGE,
        useValue: { location, connect: (next: RoutePageSource) => (route = next) },
      },
    ],
  });
  const fixture = TestBed.createComponent(ConnectionPage);
  fixture.componentRef.setInput("routeId", "connection");
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  TestBed.tick();
  const find = <T extends Element = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector);
  const get = <T extends Element = HTMLElement>(selector: string) => {
    const element = find<T>(selector);
    if (!element) throw new Error(`Nothing matches ${selector}`);
    return element;
  };
  const input = (label: string) => get<HTMLInputElement>(`input[aria-label="${label}"]`);
  const value = (label: string) => find<HTMLInputElement>(`input[aria-label="${label}"]`);
  const button = (label: string, scope: ParentNode = root) =>
    [...scope.querySelectorAll("button")].find((element) => text(element) === label);
  const state = () => {
    const host = find("#settings-connection-host");
    const metric = (label: string) =>
      text(
        [...root.querySelectorAll(".connection-ping__stats dt")].find(
          (term) => text(term) === label,
        )?.nextElementSibling,
      );
    return {
      hostName: text(find(".config-host__name")) ?? null,
      hostElement: find(".config-host__name"),
      hostSkeleton: find(".config-host__name .skeleton"),
      busy: host?.getAttribute("aria-busy"),
      placeholders: host?.querySelectorAll('.skeleton[aria-hidden="true"]').length,
      activity: text(find(".connection-activity")),
      activityFailed: text(find(".connection-activity"))?.includes("Couldn’t refresh activity."),
      cpuDegraded: find("app-gateway-cpu-vital app-sparkline")?.classList.contains("degraded"),
      ping: text(find(".connection-ping")),
      pingNotice: text(find(".connection-ping__error")),
      average: metric("Avg ping"),
      p50: metric("p50"),
      p95: metric("p95"),
      p99: metric("p99"),
      secret: value("Gateway secret")?.value,
      secretType: value("Gateway secret")?.type,
      session: value("Default session")?.value,
    };
  };
  const settled = (assertion: () => void) =>
    vi.waitFor(
      () => {
        TestBed.tick();
        assertion();
      },
      { interval: 0 },
    );
  const check = (expected: Partial<ReturnType<typeof state>>) =>
    settled(() => expect(state()).toMatchObject(expected));
  const advance = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  };
  return {
    root,
    find,
    get,
    input,
    button,
    state,
    settled,
    check,
    advance,
    confirm,
    route: () => route!,
    destroy: () => fixture.destroy(),
    edit(label: string, next: string) {
      const field = input(label);
      field.value = next;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      TestBed.tick();
    },
    /** With a mouse, or with the keyboard, for which a click has no count. */
    press(element: HTMLElement | undefined, detail = 1) {
      element!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
      TestBed.tick();
    },
  };
}

function setup(request: RequestHandler = async () => deviceSystemInfo, ping?: RequestHandler) {
  const current = source(request, ping);
  return { ...mount(current.gateway), ...current };
}

const display = (snapshot: Partial<ApplicationGatewaySnapshot> = {}) => {
  const current = source(undefined, undefined, snapshot);
  return { ...mount(current.gateway), ...current };
};

const authHello = (authMode: "token" | "password" | "trusted-proxy"): GatewayHelloOk => ({
  ...gatewayHelloForMethods(METHODS),
  snapshot: { authMode },
});

describe("the sign-in of this browser", () => {
  it.each([
    { phase: "stopped", stale: false },
    { phase: "reconnecting", stale: false },
    { phase: "connected", stale: false },
    { phase: "offline", stale: true },
  ] as const)(
    "requires a current confirmation while $phase (stale=$stale)",
    async ({ phase, stale }) => {
      const { gateway } = createApplicationGateway(
        createApplicationGatewaySnapshot({ phase, sessionKey: "main" }),
      );
      let stored = true;
      gateway.hasStoredDeviceToken = () => stored;
      gateway.forgetDeviceToken = vi.fn(() => {
        stored = false;
        return true;
      });
      const page = mount(gateway);
      const forget = () => page.button("Forget this browser");
      expect(page.get(".connection-forget").id).toBe("connection.forgetDevice");
      page.confirm.mockResolvedValueOnce(false);
      page.press(forget());
      await vi.waitFor(() => expect(page.confirm).toHaveBeenCalledOnce());
      await Promise.resolve();
      expect(gateway.forgetDeviceToken).not.toHaveBeenCalled();
      const answer = Promise.withResolvers<boolean>();
      page.confirm.mockReturnValueOnce(answer.promise);
      page.press(forget());
      expect(page.confirm).toHaveBeenLastCalledWith(
        expect.objectContaining({ message: contains("gateway.example.test"), danger: true }),
      );
      if (stale) gateway.connection.gatewayUrl = "wss://other.example.test";
      answer.resolve(true);
      await answer.promise;
      await Promise.resolve();
      if (stale) {
        await Promise.resolve();
        expect(gateway.forgetDeviceToken).not.toHaveBeenCalled();
        return;
      }
      await page.settled(() => expect(gateway.forgetDeviceToken).toHaveBeenCalledOnce());
      await page.settled(() => expect(forget()).toBeUndefined());
    },
  );
});

describe("the measurements", () => {
  it("shares the poll with other readers and stops while hidden or destroyed", async () => {
    vi.useFakeTimers();
    const setVisibility = mockDocumentVisibility();
    const request = systemInfoMock().mockResolvedValue(gatewaySystemInfo);
    const page = setup(request);
    expect(request).toHaveBeenCalledTimes(1);
    await page.advance(5_000);
    await readSystemInfo(page.gateway);
    expect(request).toHaveBeenCalledTimes(1);
    await page.advance(55_000);
    expect(request).toHaveBeenCalledTimes(7);
    setVisibility("hidden");
    await page.advance(60_000);
    expect(request).toHaveBeenCalledTimes(7);
    setVisibility("visible");
    globalThis.dispatchEvent(new Event("focus"));
    await page.advance(0);
    expect(request).toHaveBeenCalledTimes(8);
    page.destroy();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).toHaveBeenCalledTimes(8);
  });

  it("shows average and nearest-rank percentiles for the last 100 successful round trips", async () => {
    vi.useFakeTimers();
    mockDocumentVisibility();
    const elapse = mockClock();
    const durations = [9_999, ...Array.from({ length: 100 }, (_, index) => 100 - index)];
    const page = setup(undefined, async () => {
      elapse(durations.shift()!);
      return null;
    });
    await page.check({ average: "9999.0 ms" });
    await page.advance(1_000_000);
    await page.check({ average: "50.5 ms", p50: "50.0 ms", p95: "95.0 ms", p99: "99.0 ms" });
  });

  it("keeps one ping in flight, excludes failures and hidden responses, and cancels on exit", async () => {
    vi.useFakeTimers();
    const setVisibility = mockDocumentVisibility();
    const elapse = mockClock();
    const responses = Array.from({ length: 5 }, () => Promise.withResolvers<null>());
    let nextResponse = 0;
    const ping = vi.fn<RequestHandler>(() => responses[nextResponse++]!.promise);
    const page = setup(undefined, ping);
    expect(page.state().average).toBe("—");
    elapse(20);
    responses[0]!.resolve(null);
    await page.check({ average: "20.0 ms" });
    await page.advance(20_000);
    expect(ping).toHaveBeenCalledTimes(2);
    expect(ping.mock.calls[1]?.[2]).toEqual({
      timeoutMs: 10_000,
      signal: expect.any(AbortSignal),
    });
    responses[1]!.reject(new Error("Gateway request timed out"));
    const failureNotice = "The last Gateway ping failed. OpenClaw will try again.";
    await page.check({ pingNotice: failureNotice, average: "20.0 ms" });
    await page.advance(10_000);
    expect(ping).toHaveBeenCalledTimes(3);
    setVisibility("hidden");
    expect(ping.mock.calls[2]?.[2]?.signal?.aborted).toBe(true);
    elapse(9_980);
    responses[2]!.resolve(null);
    await page.advance(10_000);
    expect(ping).toHaveBeenCalledTimes(3);
    await page.check({ average: "20.0 ms", pingNotice: failureNotice });
    setVisibility("visible");
    elapse(40);
    responses[3]!.resolve(null);
    await page.check({ average: "30.0 ms", pingNotice: "" });
    await page.advance(10_000);
    page.destroy();
    expect(ping.mock.calls[4]?.[2]?.signal?.aborted).toBe(true);
    responses[4]!.resolve(null);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(ping).toHaveBeenCalledTimes(5);
  });

  it.each(["reconnect", "client", "client error"] as const)(
    "retires diagnostics and reconciles drafts after a %s change",
    async (change) => {
      vi.useFakeTimers();
      mockDocumentVisibility();
      const elapse = mockClock();
      const stale = Promise.withResolvers<null>();
      const fresh = Promise.withResolvers<null>();
      const staleStatus = Promise.withResolvers<SystemInfoResult>();
      const freshStatus = Promise.withResolvers<SystemInfoResult>();
      const request = vi
        .fn<RequestHandler>()
        .mockResolvedValueOnce(gatewaySystemInfo)
        .mockReturnValueOnce(staleStatus.promise)
        .mockReturnValueOnce(freshStatus.promise);
      const ping = vi
        .fn<RequestHandler>()
        .mockImplementationOnce(async () => {
          elapse(20);
          return null;
        })
        .mockReturnValueOnce(stale.promise)
        .mockReturnValueOnce(fresh.promise);
      const current = source(request, ping);
      Object.assign(current.gateway.connection, {
        token: "replacement-token",
        password: "replacement-password",
      });
      const page = mount(current.gateway);
      page.edit("Gateway secret", "draft-secret");
      page.edit("Default session", "draft-session");
      page.press(page.get('button[aria-label="Reveal value"]'));
      await page.check({
        average: "20.0 ms",
        activity: contains("432 MB"),
        secretType: "text",
      });
      await page.advance(10_000);
      if (change === "reconnect") {
        current.publish({ phase: "reconnecting" });
        await page.check({ ping: undefined, secretType: "password", hostName: null });
        expect(page.state().activity).toBe("Reconnect to see activity.");
        current.publish({
          phase: "connected",
          sessionKey: "remote-session",
          hello: gatewayHelloForMethods(METHODS),
        });
        await page.check({ secret: "draft-secret", session: "draft-session" });
      } else {
        current.publish({ client: client(request, ping) });
        await page.check({
          secret: "replacement-token",
          session: "draft-session",
          secretType: "password",
        });
      }
      expect(ping.mock.calls[1]?.[2]?.signal?.aborted).toBe(true);
      expect(request.mock.calls[1]?.[2]?.signal?.aborted).toBe(true);
      elapse(500);
      stale.resolve(null);
      if (change === "client error") staleStatus.reject(new Error("unknown method: system.info"));
      else staleStatus.resolve({ ...gatewaySystemInfo, machineName: "Stale" });
      await page.check({ average: "—", activity: excludes("432 MB") });
      await page.advance(10_000);
      expect(request).toHaveBeenCalledTimes(3);
      await page.check({ hostSkeleton: expect.any(HTMLElement), hostName: excludes("Stale") });
      elapse(10);
      fresh.resolve(null);
      freshStatus.resolve({
        ...deviceSystemInfo,
        machineName: "Current",
        eventLoop: { ...gatewayActivity.eventLoop, cpuCoreRatio: 0.7, delayP99Ms: 5 },
      });
      await page.check({
        average: "510.0 ms",
        activity: contains("0.70 cores"),
        hostName: "Current",
      });
    },
  );

  it("shares one host and activity poll independently of ping and reports failed refreshes", async () => {
    vi.useFakeTimers();
    const setVisibility = mockDocumentVisibility();
    const initial = Promise.withResolvers<SystemInfoResult>();
    const next = Promise.withResolvers<SystemInfoResult>();
    const recovery = Promise.withResolvers<SystemInfoResult>();
    const request = vi
      .fn<RequestHandler>()
      .mockReturnValueOnce(initial.promise)
      .mockReturnValueOnce(next.promise)
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockReturnValueOnce(recovery.promise)
      .mockResolvedValue(gatewaySystemInfo);
    const page = setup(request);
    expect(page.state().placeholders).toBeGreaterThan(0);
    expect(page.state().busy).toBe("true");
    initial.resolve(gatewaySystemInfo);
    await page.check({ placeholders: 0, busy: "false", hostName: "Gateway" });
    const { hostElement } = page.state();
    const session = page.input("Default session");
    const url = page.input("Gateway URL");
    const secret = page.input("Gateway secret");
    page.edit("Default session", "kept-session");
    session.focus();
    expect(page.state().activity).toContain("432 MB");
    expect(page.state().activity).toContain("210 MB");
    await page.advance(10_000);
    await page.check({ placeholders: 0, busy: "true", hostName: "Gateway" });
    expect(page.state().hostElement).toBe(hostElement);
    expect(page.input("Default session")).toBe(session);
    expect(session.value).toBe("kept-session");
    expect(document.activeElement).toBe(session);
    await page.advance(10_000);
    expect(request).toHaveBeenCalledTimes(2);
    next.resolve({
      ...gatewaySystemInfo,
      machineName: "Fresh host",
      eventLoop: {
        ...gatewayActivity.eventLoop,
        cpuCoreRatio: 0.6,
        delayP99Ms: 50,
        reasons: ["cpu"],
      },
    });
    await page.check({
      activity: contains("0.60 cores"),
      hostName: "Fresh host",
      cpuDegraded: true,
    });
    await page.advance(10_000);
    await page.check({
      activityFailed: true,
      placeholders: 0,
      busy: "false",
      hostName: "Fresh host",
      activity: contains("0.60 cores"),
    });
    expect(text(page.find(".connection-activity__note"))).toBe(
      "Couldn’t refresh activity. OpenClaw will try again.",
    );
    await page.advance(10_000);
    await page.check({ activityFailed: true, busy: "true" });
    url.focus();
    url.setSelectionRange(4, 7);
    recovery.resolve(gatewaySystemInfo);
    await page.check({ activityFailed: false, busy: "false" });
    expect(page.state().hostElement).toBe(hostElement);
    expect(session.value).toBe("kept-session");
    expect(page.input("Gateway URL")).toBe(url);
    expect(page.input("Gateway secret")).toBe(secret);
    expect(document.activeElement).toBe(url);
    expect([url.selectionStart, url.selectionEnd]).toEqual([4, 7]);
    const hidden = Promise.withResolvers<SystemInfoResult>();
    request.mockReturnValueOnce(hidden.promise);
    await page.advance(10_000);
    setVisibility("hidden");
    expect(request.mock.calls[4]?.[2]?.signal?.aborted).toBe(true);
    hidden.resolve({ ...gatewaySystemInfo, machineName: "Hidden stale host" });
    await page.advance(10_000);
    await page.check({ hostName: excludes("Hidden stale host") });
    expect(request).toHaveBeenCalledTimes(5);
    setVisibility("visible");
    await page.settled(() => expect(request).toHaveBeenCalledTimes(6));
    page.destroy();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(request).toHaveBeenCalledTimes(6);
  });

  it("explains the processor time of the gateway in a tooltip that also opens by touch", async () => {
    const cpuBreakdown = {
      mainThreadCoreRatio: 0.12,
      workerCoreRatio: 0.08,
      otherThreadsCoreRatio: 0.04,
      hostUtilization: 0.31,
      hostCpuCount: 8,
    };
    const page = setup(async () => ({
      ...gatewaySystemInfo,
      eventLoop: { ...gatewayActivity.eventLoop, cpuBreakdown },
    }));
    await page.check({ activity: contains("0.24 cores") });
    expect(page.state().activity).toContain("Host 31%");
    const trigger = page.get('button[aria-label="Show Gateway CPU breakdown"]');
    trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
    page.press(trigger);
    await overlaySettled();
    TestBed.tick();
    const detail = document.querySelector(".gateway-cpu-detail");
    const facts = [...detail!.querySelectorAll("dl > div")].map(text);
    expect(facts).toEqual([
      contains("24%"),
      contains("12%"),
      contains("8%"),
      contains("≈4%"),
      contains("31%"),
      contains("42%"),
    ]);
  });

  it("stops polling after a missing-read-scope error", async () => {
    vi.useFakeTimers();
    mockDocumentVisibility();
    const request = vi
      .fn<RequestHandler>()
      .mockResolvedValueOnce(deviceSystemInfo)
      .mockRejectedValueOnce(missingReadScopeErrorFixture())
      .mockResolvedValue(deviceSystemInfo);
    const page = setup(request);
    await page.advance(10_000);
    await page.check({ hostName: null, activityFailed: false });
    page.publish({ sessionKey: "another-session" });
    await page.advance(20_000);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each(["advertisement", "scope"] as const)(
    "retires pending diagnostics when their %s disappears",
    async (change) => {
      const response = Promise.withResolvers<SystemInfoResult>();
      const request = vi
        .fn<RequestHandler>()
        .mockReturnValueOnce(response.promise)
        .mockResolvedValue(deviceSystemInfo);
      const pendingPing = Promise.withResolvers<null>();
      const ping = vi
        .fn<RequestHandler>()
        .mockReturnValueOnce(pendingPing.promise)
        .mockResolvedValue(null);
      const page = setup(request, ping);
      page.publish({
        hello: gatewayHelloForMethods(
          change === "advertisement" ? [] : METHODS,
          change === "scope" ? ["operator.sessions.read"] : ["operator.admin"],
        ),
      });
      response.resolve(deviceSystemInfo);
      pendingPing.resolve(null);
      await page.check({ hostElement: null, average: "—", activityFailed: false });
      expect(ping.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);
      page.publish({ hello: gatewayHelloForMethods(METHODS) });
      await page.check({ hostName: "Gateway" });
      expect(request).toHaveBeenCalledTimes(2);
    },
  );

  it.each(["session-only", "unadvertised", "unknown"] as const)(
    "settles %s diagnostics without requests or retry notices and resumes after reconnect",
    async (kind) => {
      vi.useFakeTimers();
      mockDocumentVisibility();
      const request = vi.fn<RequestHandler>(async () => gatewaySystemInfo);
      const ping = pingMock();
      const current = source(request, ping, {
        hello:
          kind === "unknown"
            ? null
            : gatewayHelloForMethods(
                kind === "unadvertised" ? [] : METHODS,
                kind === "session-only" ? ["operator.sessions.read"] : ["operator.read"],
              ),
      });
      const page = mount(current.gateway);
      await page.advance(20_000);
      expect(request).not.toHaveBeenCalled();
      expect(ping).not.toHaveBeenCalled();
      expect(page.root.textContent).not.toContain("Retrying");
      expect(page.find(".skeleton")).toBeNull();
      expect(page.root.textContent).toContain("Connected");
      expect(page.state().activity).toContain("Host activity isn’t available for this connection.");
      current.publish({ phase: "reconnecting" });
      current.publish({
        phase: "connected",
        hello: gatewayHelloForMethods(METHODS, ["operator.read"]),
      });
      await page.check({ hostName: "Gateway", activity: contains("432 MB") });
      expect(ping).toHaveBeenCalledOnce();
    },
  );

  it("settles denied pings until a fresh connection and preserves independent host polling", async () => {
    vi.useFakeTimers();
    mockDocumentVisibility();
    const ping = vi
      .fn<RequestHandler>()
      .mockRejectedValueOnce(missingReadScopeErrorFixture())
      .mockResolvedValue(null);
    const request = vi.fn<RequestHandler>(async () => deviceSystemInfo);
    const page = setup(request, ping);
    await page.check({ hostName: "Gateway" });
    page.publish({ sessionKey: "another-session" });
    await page.advance(20_000);
    expect(ping).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(3);
    await page.check({ pingNotice: "Ping isn’t available for this connection." });
    page.publish({ phase: "reconnecting" });
    page.publish({ phase: "connected", hello: gatewayHelloForMethods(METHODS) });
    await page.check({ hostName: "Gateway", average: contains("ms") });
    expect(ping).toHaveBeenCalledTimes(2);
  });

  it("reads again when the page is reloaded", async () => {
    vi.useFakeTimers();
    mockDocumentVisibility();
    const ping = pingMock();
    const page = setup(undefined, ping);
    await page.check({ hostName: "Gateway" });
    expect(page.route().status()).toEqual({ kind: "ready" });
    page.route().reload!();
    expect(ping).toHaveBeenCalledTimes(2);
  });
});

describe("the address and the secret", () => {
  it.each([
    ["saved-token", "saved-password", "secret"],
    ["", "injected-password", "secret"],
    ["old-token", "old-password", "url"],
  ])(
    "replaces credentials without retaining a hidden secret: %s / %s",
    (token, password, change) => {
      const displayed = token || password;
      const authMode = token ? "token" : "password";
      const current = source(undefined, undefined, { hello: authHello(authMode) });
      const gatewayUrl = "wss://gateway.example/openclaw";
      Object.assign(current.gateway.connection, { gatewayUrl, token, password });
      const connect = vi.spyOn(current.gateway, "connect");
      const page = mount(current.gateway);
      const secret = () => page.input("Gateway secret");
      expect(secret()).toMatchObject({
        value: displayed,
        type: "password",
        placeholder: "Paste the token or type the password",
      });
      expect(page.root.textContent).not.toContain(displayed);
      expect(page.root.textContent).toContain(`Enter the Gateway ${authMode}.`);
      page.press(page.button("Reconnect"));
      expect(connect).toHaveBeenLastCalledWith();
      const changedUrl = change === "url";
      const otherUrl = "wss://other-gateway.example/openclaw";
      page.edit(changedUrl ? "Gateway URL" : "Gateway secret", changedUrl ? otherUrl : "");
      expect(secret().value).toBe("");
      if (!changedUrl) page.edit("Gateway secret", "edited-secret");
      page.press(page.button("Apply and reconnect"));
      expect(connect).toHaveBeenLastCalledWith({
        gatewayUrl: changedUrl ? otherUrl : gatewayUrl,
        token: changedUrl ? "" : "edited-secret",
        password: "",
      });
    },
  );

  it("swaps the connection action slot in place while the draft differs", () => {
    const page = setup();
    const buttons = () => [
      ...page.root.querySelectorAll<HTMLButtonElement>(".connection-actions button"),
    ];
    const connect = page.button("Reconnect");
    expect(buttons().map(text)).toEqual(["Reconnect"]);
    expect(page.root.textContent).not.toContain("Reconnect to the current Gateway to try again.");
    expect(connect?.dataset["kind"]).toBe("tertiary");
    page.edit("Gateway secret", "draft-token");
    expect(buttons().map(text)).toEqual(["Discard changes", "Apply and reconnect"]);
    expect(buttons()[1]).toBe(connect);
    expect(connect?.dataset["kind"]).toBe("primary");
    expect(page.root.textContent).toContain("Connection changes haven’t been applied.");
    page.edit("Gateway secret", "");
    expect(buttons().map(text)).toEqual(["Reconnect"]);
    page.edit("Gateway secret", "draft-token");
    page.press(buttons()[0]);
    expect(page.input("Gateway secret").value).toBe("");
    expect(buttons().map(text)).toEqual(["Reconnect"]);
    expect(document.activeElement).not.toBe(page.input("Gateway URL"));
  });

  it("keeps the keyboard in the field whose buttons go away", () => {
    const current = source();
    current.gateway.setSessionKey = (sessionKey) => current.publish({ sessionKey });
    const page = mount(current.gateway);
    page.edit("Gateway URL", "wss://regional-gateway.example.test");
    page.press(page.button("Discard changes"), 0);
    expect(document.activeElement).toBe(page.input("Gateway URL"));
    expect(page.input("Gateway URL").value).toBe("ws://gateway.example.test");
    const session = page.input("Default session");
    page.edit("Default session", "dropped-draft");
    page.press(page.button("Discard changes"), 0);
    expect(document.activeElement).toBe(session);
    expect(session.value).toBe("main");
    page.edit("Default session", "retained-draft");
    page.input("Gateway URL").focus();
    page.press(page.button("Save"), 0);
    expect(document.activeElement).toBe(session);
    expect(session.value).toBe("retained-draft");
  });

  it("saves and discards session edits independently of the pending connection", () => {
    const current = source();
    const connect = vi.spyOn(current.gateway, "connect");
    current.gateway.setSessionKey = vi.fn((sessionKey: string) => {
      current.publish({ sessionKey: sessionKey.trim() });
    });
    const page = mount(current.gateway);
    const section = page.input("Default session").closest(".settings-section")!;
    const button = (name: string) => page.button(name, section);
    page.edit("Gateway secret", "pending-token");
    page.edit("Default session", "main-other");
    page.edit("Default session", "main");
    expect(button("Save")).toBeUndefined();
    expect(button("Discard changes")).toBeUndefined();
    page.edit("Default session", "  saved-session  ");
    page.press(button("Save"));
    expect(page.state()).toMatchObject({ session: "saved-session", secret: "pending-token" });
    expect(current.gateway.snapshot.sessionKey).toBe("saved-session");
    expect(text(section)).toContain("Saved");
    expect(connect).not.toHaveBeenCalled();
    page.edit("Default session", " ");
    expect(button("Save")?.disabled).toBe(true);
    page.press(button("Discard changes"));
    expect(page.state().session).toBe("saved-session");
  });

  it("hides ingress credentials while preserving connection errors and recovery", () => {
    document.documentElement.dataset["openclawRemoteIngress"] = "true";
    const page = display({ phase: "offline", lastError: "Ingress unavailable" });
    expect(page.find('[aria-label="Gateway URL"]')).toBeNull();
    expect(page.find('[aria-label="Gateway secret"]')).toBeNull();
    expect(page.root.textContent).toContain("Ingress unavailable");
    expect(text(page.find(".connection-actions button"))).toBe("Retry connection");
  });

  it("disables connection actions while starting and hides errors after connection", () => {
    const page = display({ phase: "starting", lastError: "connect failed: unauthorized" });
    const connect = page.get<HTMLButtonElement>(".connection-actions button");
    expect(connect.dataset["kind"]).toBe("tertiary");
    expect(connect.disabled).toBe(true);
    expect(text(connect)).toBe("Connecting…");
    const status = page.get('.settings-row[role="status"]');
    const kind = () => status.querySelector<HTMLElement>(".settings-status")?.dataset["kind"];
    expect(status.textContent).toContain("Starting…");
    expect(status.textContent).toContain("connect failed: unauthorized");
    expect(kind()).toBe("warn");
    expect(text(status.closest(".settings-section")?.querySelector("h2"))).toBe("Connection");
    page.publish({ phase: "stopped" });
    expect(kind()).toBe("danger");
    expect(text(connect)).toBe("Retry connection");
    expect(page.root.textContent).toContain("Reconnect to the current Gateway to try again.");
    page.publish({ phase: "connected" });
    expect(kind()).toBe("ok");
    expect(page.root.textContent).not.toContain("connect failed: unauthorized");
    expect(page.button("Reconnect")?.disabled).toBe(false);
    page.publish({ phase: "reload-required" });
    page.edit("Gateway secret", "draft-token");
    expect(text(status)).toContain("Reload required");
    expect(page.button("Reconnect")?.disabled).toBe(true);
    expect(page.button("Discard changes")).toBeUndefined();
  });

  it("says how it is connected", () => {
    const page = display({
      hello: {
        ...authHello("token"),
        policy: { tickIntervalMs: 1_500, maxPayload: 1, maxBufferedBytes: 1 },
      },
    });
    const facts = page
      .get('.settings-row[role="status"]')
      .querySelectorAll(".connection-facts__items > span");
    expect([...facts].map(text)).toEqual(["gateway.example.test", "Token", "1.5s tick"]);
  });

  it("shows setup-code guidance only for a mobile setup code", () => {
    const page = display();
    const hint = () =>
      page
        .input("Gateway secret")
        .closest(".settings-row__control")
        ?.querySelector('[role="status"]');
    const setupCode = { url: "wss://gateway.example", bootstrapToken: "synthetic-bootstrap-token" };
    page.edit("Gateway secret", btoa(JSON.stringify(setupCode)).replace(/[=]+$/gu, ""));
    expect(hint()?.textContent).toContain("device setup code for the OpenClaw mobile app");
    expect(page.root.textContent).toContain("openclaw gateway auth-token --show");
    page.edit("Gateway secret", "tok");
    expect(hint()).toBeNull();
  });

  it("scopes trusted-proxy credentials to the live target", () => {
    const page = display({ hello: authHello("trusted-proxy") });
    expect(page.find('[aria-label="Gateway secret"]')).toBeNull();
    expect(text(page.find(".settings-row__control .settings-status"))).toBe("Trusted proxy");
    expect(page.root.textContent).toContain("Authenticated via trusted proxy.");
    page.edit("Gateway URL", "wss://other.example");
    expect(page.input("Gateway secret")).toBeDefined();
    expect(page.root.textContent).not.toContain("Authenticated via trusted proxy.");
  });
});

describe("the host of the gateway", () => {
  it("renders host identity and resource meters, including disk removal", async () => {
    vi.useFakeTimers();
    mockDocumentVisibility();
    const disks = [
      { path: "/", totalBytes: 1024 ** 4, availableBytes: 512 * 1024 ** 3 },
      { path: "/archive", totalBytes: 2 * 1024 ** 4, availableBytes: 100 * 1024 ** 3 },
      { path: "/unknown", totalBytes: 0, availableBytes: 0 },
    ];
    const info: SystemInfoResult = {
      ...deviceSystemInfo,
      loadAverage: [6.5, 1.2, 1],
      lanAddress: "192.168.1.20",
      port: 18789,
      cpuModel: "Apple M4",
      diskPath: "/legacy",
      diskTotalBytes: 1000,
      diskAvailableBytes: 500,
      disks,
    };
    const request = vi.fn<RequestHandler>(async () => info);
    const page = setup(request);
    await page.check({ hostName: "Gateway" });
    expect(page.get(".config-host__name").title).toBe("gateway.test");
    expect(text(page.find(".config-host__address"))).toBe("192.168.1.20:18789");
    const meters = [...page.root.querySelectorAll<HTMLElement>('[role="meter"]')].map((meter) => [
      meter.getAttribute("aria-label"),
      meter.getAttribute("aria-valuenow"),
      meter.dataset["tone"],
    ]);
    expect(meters).toEqual([
      [contains("CPU"), "81", "warn"],
      [contains("Memory"), "63", "ok"],
      [contains("Disk /"), "50", "ok"],
      [contains("Disk /archive"), "95", "critical"],
    ]);
    expect(page.root.textContent).not.toContain("/unknown");
    for (const remaining of [disks.slice(0, 1), [], undefined]) {
      request.mockResolvedValue({ ...info, disks: remaining });
      await page.advance(10_000);
      await page.settled(() =>
        expect(page.root.querySelectorAll(".config-host__stat")).toHaveLength(
          2 + (remaining?.length ?? 0),
        ),
      );
      expect(page.root.textContent).not.toContain("/archive");
      expect(page.root.textContent).not.toContain("/legacy");
    }
  });
});
