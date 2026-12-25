import { Component, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { cancelStaleChunkRecovery } from "@ui/app/stale-chunk-reload.ts";
import { logbookStatus, logbookTimeline } from "@ui/pages/plugin/logbook.test-support.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { isLogbookTab, LOGBOOK_VIEW, LogbookHost } from "./logbook-host";
import { flush, logbookQueries, waitFor, watchToasts } from "./testing/logbook-page";

/** From the tests of the bundled view in ui/src/pages/plugin/plugin-page.test.tsx. */
const TABS = [{ pluginId: "logbook", id: "logbook", label: "Logbook" }] as unknown as NonNullable<
  ApplicationGatewaySnapshot["hello"]
>["controlUiTabs"];

afterEach(() => vi.useRealTimers());

function mountHost(
  options: {
    request?: (method: string) => Promise<unknown>;
    load?: () => Promise<Type<unknown>>;
  } = {},
) {
  const client = gatewayClient(options.request);
  const hello = { ...gatewayHello(), controlUiTabs: TABS };
  const gateway = createGatewayFixture({ client, hello });
  let location = { pathname: "/plugin", search: "?plugin=logbook&id=logbook", hash: "" };
  const listeners = new Set<(state: { location: typeof location }) => void>();
  const router = {
    getState: () => ({ location }),
    subscribe: (listener: (state: { location: typeof location }) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        // SAFETY: the host reads nothing else of the context for a tab without a frame.
        useValue: { gateway: gateway.gateway, router } as unknown as ApplicationContext,
      },
      ...(options.load ? [{ provide: LOGBOOK_VIEW, useValue: options.load }] : []),
    ],
  });
  const fixture = TestBed.createComponent(LogbookHost);
  flush();
  return {
    ...logbookQueries(fixture.nativeElement),
    gateway,
    listeners,
    destroy: () => fixture.destroy(),
    leave() {
      location = { ...location, search: "?plugin=notes&id=board" };
      for (const listener of [...listeners]) listener({ location });
    },
  };
}

const answer = (method: string) =>
  method === "logbook.status"
    ? logbookStatus("2026-07-05", { todayCards: 0 })
    : logbookTimeline("2026-07-05");

it("knows the tab of the Logbook", () => {
  expect(isLogbookTab({ pluginId: "logbook", id: "logbook" })).toBe(true);
  expect(isLogbookTab({ pluginId: "logbook", id: "other" })).toBe(false);
  expect(isLogbookTab({ pluginId: "other", id: "logbook" })).toBe(false);
  expect(isLogbookTab(undefined)).toBe(false);
});

it("retires pending Logbook reads when the connection is replaced", async () => {
  const pending = createDeferred();
  let held = true;
  const request = vi.fn(async (method: string) => {
    if (held) {
      await pending.promise;
    }
    return answer(method);
  });
  const host = mountHost({ request });
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  const first = host.query(".logbook");
  vi.useFakeTimers({ now: new Date(2026, 6, 5, 12).getTime() });
  host.gateway.publish({ phase: "stopped" });
  flush();
  expect(host.query(".logbook")).not.toBe(first);
  expect(host.button("Analyze now").disabled).toBe(true);
  held = false;
  pending.resolve();
  await Promise.all(request.mock.results.map((entry) => entry.value));
  await vi.advanceTimersByTimeAsync(60_000);
  flush();
  expect(host.query(".logbook__chips")).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);

  host.gateway.publish({ phase: "connected" });
  await waitFor(() => expect(host.query(".logbook__chips")).not.toBeNull());
  expect(host.text(".logbook__day")).toBe("2026-07-05");
  expect(request).toHaveBeenCalledTimes(4);
});

it("keeps the view through an update that leaves the connection as it is", async () => {
  const request = vi.fn(async (method: string) => answer(method));
  const host = mountHost({ request });
  await waitFor(() => expect(host.query(".logbook__chips")).not.toBeNull());
  const view = host.query(".logbook");
  request.mockClear();
  host.gateway.publish({ lastError: "one request failed" });
  flush();
  expect(host.query(".logbook")).toBe(view);
  expect(request).not.toHaveBeenCalled();
});

it("says nothing about an action whose address the reader has left", async () => {
  const toasts = watchToasts();
  const pending = createDeferred<unknown>();
  const host = mountHost({
    request: async (method) =>
      method === "logbook.capture.set" ? pending.promise : answer(method),
  });
  await waitFor(() => expect(host.queryButton("Pause capture")).not.toBeNull());
  host.button("Pause capture").click();
  await waitFor(() => expect(host.text(".logbook__chip")).toBe("Pausing capture…"));
  host.leave();
  await waitFor(() => expect(host.text(".logbook__chip")).toBe("Capturing every 30s"));
  pending.reject(new Error("Too late."));
  await waitFor(() => expect(host.button("Pause capture").getAttribute("aria-busy")).toBeNull());
  expect(toasts).not.toHaveBeenCalled();
});

it("lets go of the gateway and of the router when it is closed", () => {
  const host = mountHost({ load: () => new Promise(() => {}) });
  expect([host.gateway.listeners.size, host.listeners.size]).toEqual([1, 1]);
  host.destroy();
  expect([host.gateway.listeners.size, host.listeners.size]).toEqual([0, 0]);
});

@Component({ template: "recovered Logbook view" })
class Recovered {}

it("retries the rejected view and recovers without a gateway update", async () => {
  const first = createDeferred<Type<unknown>>();
  const second = createDeferred<Type<unknown>>();
  const load = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const host = mountHost({ load });
  expect(host.query('[role="status"]')).not.toBeNull();
  first.reject(new Error("Logbook chunk failed"));
  await waitFor(() =>
    expect(host.query('[role="alert"]')?.textContent).toContain("Logbook chunk failed"),
  );
  host.query<HTMLButtonElement>('[role="alert"] button')!.click();
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  second.resolve(Recovered);
  await waitFor(() => expect(host.container.textContent).toContain("recovered Logbook view"));
  expect(host.query('[role="alert"]')).toBeNull();
});

it("looks for a newer build when the code is gone, and only while it is shown", async () => {
  const probe = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    () => new Promise(() => {}),
  );
  vi.stubGlobal("fetch", probe);
  onTestFinished(() => {
    cancelStaleChunkRecovery();
    vi.unstubAllGlobals();
  });
  const load = createDeferred<Type<unknown>>();
  const late = mountHost({ load: () => load.promise });
  late.destroy();
  load.reject(new TypeError("Failed to fetch dynamically imported module: /logbook.js"));
  await new Promise((resolve) => setTimeout(resolve));
  expect(probe).not.toHaveBeenCalled();
});

it("offers a reload when the gateway serves a newer build", async () => {
  const probe = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", probe);
  onTestFinished(() => {
    cancelStaleChunkRecovery();
    vi.unstubAllGlobals();
  });
  const host = mountHost({
    load: () =>
      Promise.reject(new TypeError("Failed to fetch dynamically imported module: /logbook.js")),
  });
  await waitFor(() => expect(host.queryButton("Reload")).not.toBeNull());
  await waitFor(() => expect(probe).toHaveBeenCalled());
});
