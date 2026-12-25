import { Component, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { SessionsUsageResult } from "@ui/pages/usage/data-types.ts";
import { createUsagePhoneLayout } from "@ui/pages/usage/phone-layout.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gatewayClient, gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import {
  createUsageFixture,
  focusDocument,
  usageDay,
  usageResult,
  usageTotals,
  type UsageFixture,
  type UsageHandler,
  type UsageParams,
} from "./testing/usage-fixture";
import { UsagePageStore } from "./usage-page.store";

let fixture: UsageFixture;
let visibility: ReturnType<typeof focusDocument>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-07T12:00:00Z"));
  visibility = focusDocument();
});

afterEach(() => {
  fixture?.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const settle = (milliseconds = 0) => vi.advanceTimersByTimeAsync(milliseconds);
const providers = (refreshing = false, plans: unknown[] = []) => ({
  updatedAt: Date.now(),
  providers: plans,
  refreshing,
});

function handler(
  usage: (params: UsageParams) => unknown,
  provider: () => unknown = () => providers(),
): UsageHandler {
  return (method, params) => {
    if (method === "sessions.usage") {
      return usage(params);
    }
    if (method === "usage.status") {
      return provider();
    }
    return method === "sessions.usage.logs" ? { logs: [] } : { points: [] };
  };
}

async function open(
  handle: UsageHandler,
  options?: Parameters<typeof createUsageFixture>[1],
): Promise<UsagePageStore> {
  fixture = createUsageFixture(handle, options);
  const store = fixture.mount();
  await settle();
  return store;
}

describe("opening the page", () => {
  it("loads thirty days once, sorted by cost, and then the provider plans", async () => {
    fixture = createUsageFixture(
      handler(
        () => usageResult(),
        () => providers(false, [{ provider: "openai", displayName: "OpenAI", windows: [] }]),
      ),
    );
    const store = fixture.mount();
    expect(store.loading()).toBe(true);
    expect(store.report.showSkeleton()).toBe(true);
    await settle();
    expect(store.loading()).toBe(false);
    expect(fixture.calls()).toHaveLength(1);
    expect(fixture.calls()[0]?.params).toMatchObject({
      startDate: "2026-07-09",
      endDate: "2026-08-07",
      agentScope: "all",
      groupBy: "family",
      projection: "overview",
      sort: "cost",
      sortDirection: "desc",
      includeContextWeight: false,
    });
    expect(store.result()?.totals.totalTokens).toBe(100);
    expect(store.providerUsage()).toHaveLength(1);
  });

  it("waits for the gateway and loads when it connects", async () => {
    const store = await open(
      handler(() => usageResult()),
      { snapshot: { phase: "connecting" } },
    );
    expect(fixture.request).not.toHaveBeenCalled();
    fixture.setGateway({ phase: "connected" });
    await settle();
    expect(fixture.calls()).toHaveLength(1);
    expect(fixture.calls("usage.status")).toHaveLength(1);
    expect(store.result()?.totals.totalTokens).toBe(100);
  });

  it.each(["scope", "client", "reconnect", "dates"] as const)(
    "retires the first load after a changed %s and reads the current query",
    async (change) => {
      const first = Promise.withResolvers<SessionsUsageResult>();
      let held = true;
      const current = usageResult([], "fresh", { totals: usageTotals(700) });
      fixture = createUsageFixture(handler(() => (held ? first.promise : current)));
      const store = fixture.mount();
      held = false;
      if (change === "scope") {
        fixture.setScope("writer");
      } else if (change === "client") {
        fixture.setGateway({ client: gatewayClient(fixture.request) });
      } else if (change === "reconnect") {
        fixture.setGateway({ phase: "reconnecting" });
        fixture.setGateway({ phase: "connected", hello: gatewayHello() });
      } else {
        store.changeDates({ startDate: "2026-08-01", endDate: "2026-08-07" });
      }
      first.resolve(usageResult());
      await settle();
      expect(store.result()?.totals.totalTokens).toBe(700);
      expect(fixture.calls()).toHaveLength(2);
      if (change === "scope") {
        expect(fixture.calls().at(-1)?.params).toMatchObject({ agentId: "writer" });
      }
      if (change === "dates") {
        expect(store.filters().startDate).toBe("2026-08-01");
      }
    },
  );

  it("masks secrets in a failed first load and clears the error on refresh", async () => {
    let fails = true;
    const store = await open(
      handler(() => {
        if (fails) {
          throw new Error("OPENAI_API_KEY=sk-1234567890abcdef");
        }
        return usageResult();
      }),
    );
    expect(store.error()).toBe("OPENAI_API_KEY=sk-123...cdef");
    expect(store.report.isEmpty()).toBe(false);
    fails = false;
    await store.refresh();
    expect(store.error()).toBeNull();
    expect(store.report.showAnalytics()).toBe(true);
  });

  it("can be created and destroyed by a conditional template block", async () => {
    @Component({
      selector: "app-usage-probe",
      template: "{{ store.loading() }}",
      providers: [UsagePageStore],
    })
    class Probe {
      readonly store = inject(UsagePageStore);
    }
    @Component({
      selector: "app-usage-host",
      imports: [Probe],
      template: "@if (open()) { <app-usage-probe /> }",
    })
    class Host {
      readonly open = signal(false);
    }
    fixture = createUsageFixture(handler(() => usageResult()));
    const host = TestBed.createComponent(Host);
    host.detectChanges();
    host.componentInstance.open.set(true);
    host.detectChanges();
    const text = () => String((host.nativeElement as HTMLElement).textContent).trim();
    expect(text()).toBe("true");
    await settle(20);
    host.detectChanges();
    expect(text()).toBe("false");
    host.componentInstance.open.set(false);
    host.detectChanges();
    expect(fixture.listeners.size).toBe(0);
  });
});

describe("permission", () => {
  it("reads nothing without operator.read and explains why", async () => {
    const store = await open(
      handler(() => usageResult()),
      { snapshot: { hello: gatewayHello([], ["operator.sessions.read"]) } },
    );
    expect(store.canRead()).toBe(false);
    expect(store.deniedMessage()).toContain("doesn’t have read access to usage");
    await store.refresh();
    expect(fixture.request).not.toHaveBeenCalled();
  });

  it("drops the report when a reconnect loses access and reloads defaults when it returns", async () => {
    const store = await open(
      handler(() => usageResult()),
      { snapshot: { hello: gatewayHello() } },
    );
    store.changeDates({ startDate: "2026-08-01", endDate: "2026-08-07" });
    store.changeDisplay({ chartMode: "cost" });
    await settle();
    fixture.setGateway({ phase: "reconnecting" });
    fixture.request.mockClear();
    fixture.setGateway({
      phase: "connected",
      hello: gatewayHello([], ["operator.sessions.read"]),
    });
    await settle(300_001);
    expect(fixture.request).not.toHaveBeenCalled();
    expect(store.canRead()).toBe(false);
    expect(store.result()).toBeNull();

    fixture.setGateway({ hello: gatewayHello() });
    await settle();
    expect(store.canRead()).toBe(true);
    expect(fixture.calls()).toHaveLength(1);
    expect(store.filters().startDate).toBe("2026-07-09");
    expect(store.display().chartMode).toBe("tokens");
  });

  it("clears the report when the gateway answers with a missing scope", async () => {
    let denied = false;
    const store = await open(
      handler(() => {
        if (denied) {
          throw new GatewayRequestError({
            code: "INVALID_REQUEST",
            message: "missing scope: operator.read",
          });
        }
        return usageResult();
      }),
    );
    denied = true;
    await store.refresh();
    expect(store.error()).toBe(store.deniedMessage());
    expect(store.result()).toBeNull();
  });
});

describe("refresh rules", () => {
  it("does not repeat a manual refresh while provider plans are pending", async () => {
    let held: PromiseWithResolvers<unknown> | undefined;
    const store = await open(
      handler(
        () => usageResult(),
        () => held?.promise ?? providers(),
      ),
    );
    fixture.request.mockClear();
    held = Promise.withResolvers<unknown>();
    const refreshing = store.refresh();
    await settle();
    expect(store.loading()).toBe(false);
    expect(store.manualRefreshPending()).toBe(true);
    await store.refresh();
    expect(fixture.calls()).toHaveLength(1);
    expect(fixture.calls("usage.status")).toHaveLength(1);
    held.resolve(providers());
    await refreshing;
    expect(store.manualRefreshPending()).toBe(false);
  });

  it("replaces a pending overview on refresh", async () => {
    let held: PromiseWithResolvers<unknown> | undefined;
    const store = await open(handler(() => held?.promise ?? usageResult()));
    held = Promise.withResolvers<unknown>();
    store.changePage(50);
    const replaced = fixture.calls().at(-1);
    expect(replaced?.signal?.aborted).toBe(false);
    held = undefined;
    await store.refresh();
    expect(replaced?.signal?.aborted).toBe(true);
    expect(store.loading()).toBe(false);
  });

  it("re-reads on focus only after five minutes and only while visible", async () => {
    await open(handler(() => usageResult()));
    const focus = async () => {
      window.dispatchEvent(new Event("focus"));
      await settle();
    };
    await settle(299_000);
    await focus();
    expect(fixture.calls()).toHaveLength(1);
    visibility.mockReturnValue("hidden");
    await settle(2_000);
    await focus();
    expect(fixture.calls()).toHaveLength(1);
    visibility.mockReturnValue("visible");
    await focus();
    expect(fixture.calls()).toHaveLength(2);
    expect(fixture.calls("usage.status")).toHaveLength(2);
  });

  it("retains totals through a failed publication and recovers with the next commit", async () => {
    let status: "stale" | "fresh" = "stale";
    const store = await open(handler(() => usageResult([], status)));
    await settle(35_000);
    expect(fixture.calls()).toHaveLength(1);
    expect(store.cacheRefresh()).toBe("retrying");
    fixture.publishUsage(1, { failed: true });
    await settle();
    expect(store.cacheRefresh()).toBe("failed");
    expect(store.report.hasData()).toBe(true);
    expect(fixture.calls()).toHaveLength(1);
    status = "fresh";
    fixture.publishUsage(2);
    fixture.publishUsage(2);
    await settle();
    expect(store.cacheRefresh()).toBe("complete");
    expect(fixture.calls()).toHaveLength(2);
    fixture.destroy();
    fixture.publishUsage(3);
    await settle();
    expect(fixture.calls()).toHaveLength(2);
    expect(fixture.listeners.size).toBe(0);
  });

  it("coalesces publications that arrive hidden or during a read", async () => {
    let held: PromiseWithResolvers<unknown> | undefined;
    const store = await open(handler(() => held?.promise ?? usageResult()));
    visibility.mockReturnValue("hidden");
    fixture.publishUsage(1);
    fixture.publishUsage(2);
    await settle();
    expect(fixture.calls()).toHaveLength(1);
    visibility.mockReturnValue("visible");
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(fixture.calls()).toHaveLength(2);

    held = Promise.withResolvers<unknown>();
    const reading = held;
    void store.refresh();
    fixture.publishUsage(3);
    fixture.publishUsage(4);
    expect(fixture.calls()).toHaveLength(3);
    held = undefined;
    reading.reject(new Error("older read failed"));
    await settle();
    expect(fixture.calls()).toHaveLength(4);
    expect(store.error()).toBeNull();
  });

  it("adopts a publication committed during the first load", async () => {
    const first = Promise.withResolvers<unknown>();
    let held = true;
    fixture = createUsageFixture(
      handler(() => (held ? first.promise : usageResult())),
      {
        snapshot: { hello: gatewayHello() },
      },
    );
    const store = fixture.mount();
    await settle();
    fixture.publishUsage(1);
    held = false;
    first.resolve(usageResult([], "stale"));
    await settle();
    expect(fixture.calls()).toHaveLength(2);
    expect(store.cacheRefresh()).toBe("complete");
  });

  it("acknowledges only the failures inside the refreshed agent scope", async () => {
    const store = await open(
      handler(() => usageResult([], "stale")),
      { scopeId: "main" },
    );
    fixture.publishUsage(1, { agentId: "other", failed: true });
    fixture.publishUsage(2, { agentId: "main", failed: true });
    expect(store.cacheRefresh()).toBe("failed");
    await store.refresh();
    expect(store.cacheRefresh()).toBe("retrying");
    for (const [scopeId, expected] of [
      ["other", "failed"],
      ["main", "retrying"],
      [null, "failed"],
    ] as const) {
      fixture.setScope(scopeId);
      await settle();
      expect(fixture.calls().at(-1)?.params).toMatchObject(
        scopeId ? { agentId: scopeId } : { agentScope: "all" },
      );
      expect(store.cacheRefresh()).toBe(expected);
    }
  });

  it("retries incomplete provider plans three times, then reports a stall", async () => {
    let incomplete = true;
    const store = await open(
      handler(
        () => usageResult(),
        () => {
          if (incomplete) {
            throw new Error("provider usage unavailable");
          }
          return providers(false, [{ provider: "openai", displayName: "OpenAI", windows: [] }]);
        },
      ),
    );
    expect(store.providerUsageUnavailable()).toBe(true);
    for (const delay of [5_000, 10_000, 20_000]) {
      expect(store.providerUsageStalled()).toBe(false);
      await settle(delay);
    }
    expect(fixture.calls("usage.status")).toHaveLength(4);
    expect(store.providerUsageStalled()).toBe(true);
    await settle(60_000);
    expect(fixture.calls("usage.status")).toHaveLength(4);
    expect(fixture.calls()).toHaveLength(1);
    incomplete = false;
    await store.refresh();
    expect(store.providerUsageStalled()).toBe(false);
    expect(store.providerUsage()).toHaveLength(1);
  });

  it("drops everything on a replaced client and resumes interrupted plans on reconnect", async () => {
    let held: PromiseWithResolvers<unknown> | undefined = Promise.withResolvers<unknown>();
    const store = await open(
      handler(
        () => usageResult(),
        () => held?.promise ?? providers(),
      ),
    );
    fixture.setGateway({ phase: "reconnecting" });
    expect(fixture.calls("usage.status")[0]?.signal?.aborted).toBe(true);
    expect(store.result()).not.toBeNull();
    held = undefined;
    fixture.setGateway({ phase: "connected" });
    await settle();
    expect(fixture.calls("usage.status")).toHaveLength(2);

    fixture.setGateway({ client: null, phase: "connecting" });
    expect(store.result()).toBeNull();
    expect(store.providerUsage()).toEqual([]);
  });
});

describe("query ownership", () => {
  it("debounces one edited date and loads a whole range at once", async () => {
    const store = await open(handler(() => usageResult()));
    fixture.request.mockClear();
    store.changeDates({ startDate: "2026-08-02" });
    expect(store.loading()).toBe(true);
    await settle(399);
    expect(fixture.request).not.toHaveBeenCalled();
    store.changeDates({ startDate: "2026-08-01", endDate: "2026-08-07" });
    await settle(1_000);
    expect(fixture.calls()).toHaveLength(1);
    expect(fixture.calls()[0]?.params).toMatchObject({
      startDate: "2026-08-01",
      endDate: "2026-08-07",
    });
  });

  it("does not repeat a date change already sent with another filter", async () => {
    const store = await open(handler(() => usageResult()));
    fixture.request.mockClear();
    store.changeDates({ startDate: "2026-08-01" });
    store.changeScope({ timeZone: "utc" });
    await settle(400);
    expect(fixture.calls()).toHaveLength(1);
    expect(fixture.calls()[0]?.params).toMatchObject({ startDate: "2026-08-01", mode: "utc" });
    store.changeScope({ timeZone: "utc" });
    expect(fixture.calls()).toHaveLength(1);
  });

  it("sends one request per text query and reports it as submitting", async () => {
    const held = new Map(
      ["alpha", "beta"].map((query) => [query, Promise.withResolvers<unknown>()] as const),
    );
    const store = await open(
      handler((params) => held.get(String(params["query"]))?.promise ?? usageResult()),
    );
    const submitted = () => fixture.calls().flatMap(({ params }) => params["query"] ?? []);
    store.changeQueryDraft("alpha");
    store.applyQuery();
    store.applyQuery();
    expect(submitted()).toEqual(["alpha"]);
    const alpha = fixture.calls().at(-1);
    store.changeQueryDraft("beta");
    expect(store.querySubmitting()).toBe(false);
    await settle(250);
    expect(submitted()).toEqual(["alpha", "beta"]);
    expect(alpha?.signal?.aborted).toBe(true);
    expect(store.querySubmitting()).toBe(true);
    held.get("beta")?.resolve(usageResult());
    await settle();
    expect(store.querySubmitting()).toBe(false);
    store.applyQuery();
    expect(submitted()).toEqual(["alpha", "beta"]);
    store.clearQuery();
    await settle(250);
    expect(store.filters()).toMatchObject({ query: "", queryDraft: "" });
    expect(submitted()).toEqual(["alpha", "beta"]);
  });

  it("keeps the calendar while days, sorting and paging load, and filter options while text loads", async () => {
    const date = "2026-08-07";
    const rows = Array.from({ length: 60 }, (_, index) => ({
      key: `agent:main:${index}`,
      model: index % 2 ? "beta" : "alpha",
      updatedAt: index,
      usage: {
        ...usageTotals(100, 1),
        activityDates: [date],
        dailyBreakdown: [{ ...usageTotals(100, 1), date, tokens: 100, cost: 1 }],
      },
    }));
    let held: PromiseWithResolvers<unknown> | undefined;
    const full = usageResult(rows, "fresh", {
      aggregates: { ...usageResult(rows).aggregates, costDaily: [usageDay(date, 6000, 60)] },
    });
    const store = await open(handler(() => held?.promise ?? structuredClone(full)));
    const finish = async () => {
      const reading = held;
      held = undefined;
      reading?.resolve(structuredClone(full));
      await settle();
    };
    expect(store.sessions()).toHaveLength(50);

    held = Promise.withResolvers<unknown>();
    store.changePage(50);
    expect(store.result()).toBeNull();
    expect(store.sessions()).toEqual([]);
    expect(store.report.analytics().sessions).toHaveLength(50);
    expect(store.report.displayTotals()).toBeNull();
    expect(store.report.mountAnalytics()).toBe(true);
    await finish();
    expect(store.sessions()).toHaveLength(10);

    held = Promise.withResolvers<unknown>();
    store.changeDisplay({ sessionSort: "recent" });
    expect(fixture.calls().at(-1)?.params).toMatchObject({ sort: "recent" });
    expect(fixture.calls().at(-1)?.params).not.toHaveProperty("offset");
    await finish();

    held = Promise.withResolvers<unknown>();
    store.selectDay(date, false, [date]);
    expect(store.filterOptionsResult()).toBeNull();
    expect(store.costDaily()).toHaveLength(1);
    expect(store.report.chartDaily()).toHaveLength(1);
    expect(store.report.showAnalytics()).toBe(true);
    await finish();
    store.clearDays();
    await settle();

    held = Promise.withResolvers<unknown>();
    store.changeQueryDraft("model:alpha");
    store.applyQuery();
    expect(store.calendarResult()).toBeNull();
    expect(store.filterOptions()?.model?.toSorted()).toEqual(["alpha", "beta"]);
    expect(store.report.showAnalytics()).toBe(false);
    expect(store.report.mountCharts()).toBe(true);
    await finish();
    expect(store.sessions()).toHaveLength(30);
    expect(store.report.showAnalytics()).toBe(true);
  });

  it.each(["scope", "timeZone", "agent", "creator", "dates"] as const)(
    "shows neither cached nor late results after a changed %s",
    async (change) => {
      let next: PromiseWithResolvers<unknown> | undefined;
      const old = usageResult([{ key: "agent:main:old", agentId: "main", usage: usageTotals(5) }]);
      const store = await open(handler(() => next?.promise ?? old));
      next = Promise.withResolvers<unknown>();
      const late = next;
      void store.refresh();
      next = Promise.withResolvers<unknown>();
      if (change === "agent") {
        fixture.setScope("writer");
      } else if (change === "dates") {
        store.changeDates({ startDate: "2026-07-01" });
      } else if (change === "creator") {
        store.changeScope({ creatorKey: "profile:alex" });
      } else {
        store.changeScope(change === "scope" ? { scope: "instance" } : { timeZone: "utc" });
      }
      const expectNothing = () => {
        expect(store.sessions()).toEqual([]);
        expect(store.filterOptions()).toBeUndefined();
        expect(store.report.mountCharts()).toBe(false);
        expect(store.report.isEmpty()).toBe(false);
        expect(store.loading()).toBe(true);
      };
      expectNothing();
      late.resolve(old);
      await settle(400);
      expectNothing();
      expect(fixture.calls().at(-1)?.params).toMatchObject(
        {
          scope: { groupBy: "instance" },
          timeZone: { mode: "utc" },
          agent: { agentId: "writer" },
          creator: { creatorKey: "profile:alex" },
          dates: { startDate: "2026-07-01" },
        }[change],
      );
      next.resolve(usageResult([{ key: "agent:writer:new", usage: usageTotals(9) }]));
      await settle();
      expect(store.sessions().map(({ key }) => key)).toEqual(["agent:writer:new"]);
    },
  );

  it("keeps the report of the same query after a failure, but not for new dates", async () => {
    let fails = false;
    const store = await open(
      handler(() => {
        if (fails) {
          throw new Error("usage temporarily unavailable");
        }
        return usageResult();
      }),
    );
    fails = true;
    await store.refresh();
    expect(store.error()).toBe("usage temporarily unavailable");
    expect(store.report.displayTotals()?.totalTokens).toBe(100);
    store.changeDates({ startDate: "2026-07-01", endDate: "2026-07-01" });
    await settle();
    expect(store.error()).toBe("usage temporarily unavailable");
    expect(store.report.displayTotals()).toBeNull();
    fails = false;
    store.applyQuery();
    await settle();
    expect(store.error()).toBeNull();
    expect(store.report.displayTotals()?.totalTokens).toBe(100);
  });

  it("extends the day selection across the displayed calendar", async () => {
    const store = await open(handler(() => usageResult()));
    const days = ["2026-08-04", "2026-08-05", "2026-08-06", "2026-08-07"];
    store.selectDay(days[0] ?? "", false, days);
    store.selectDay(days[2] ?? "", true, days);
    expect(store.filters().selectedDays).toEqual(days.slice(0, 3));
    store.clearSelections();
    expect(store.filters().selectedDays).toEqual([]);
  });
});

describe("cache states", () => {
  it.each([
    { usage: null, committed: false },
    { usage: usageTotals(0), committed: false },
    { usage: { ...usageTotals(0), computedAt: 1 }, committed: true },
  ])("tells counted zero from uncomputed usage (committed: $committed)", async (row) => {
    const store = await open(
      handler(() =>
        usageResult([{ key: "agent:main:pending", usage: row.usage }], "refreshing", {
          totals: usageTotals(0),
        }),
      ),
    );
    expect(store.report.showSkeleton()).toBe(!row.committed);
    expect(store.report.hasData()).toBe(row.committed);
    fixture.publishUsage(1, { failed: true });
    expect(store.report.showSkeleton()).toBe(false);
    expect(store.cacheRefresh()).toBe("failed");
  });

  it("reports an empty complete range and the partial notice", async () => {
    let result = usageResult([], "fresh", { totals: usageTotals(0) });
    const store = await open(handler(() => result));
    expect(store.report.isEmpty()).toBe(true);
    expect(store.report.canExport()).toEqual({ sessionsCsv: false, dailyCsv: false, json: false });
    result = usageResult([], "partial", {
      partial: { reason: "time-budget", message: "Narrow the date range." },
    });
    await store.refresh();
    expect(store.partialNotice()).toBe("Narrow the date range.");
    expect(store.report.isEmpty()).toBe(false);
  });
});

it("follows the phone media query until destroyed", () => {
  const media = Object.assign(new EventTarget(), { matches: true });
  const matchMedia = vi.fn(() => media);
  vi.stubGlobal("matchMedia", matchMedia);
  const phone: () => boolean = TestBed.runInInjectionContext(createUsagePhoneLayout);
  expect(matchMedia).toHaveBeenCalledWith("(max-width: 640px)");
  expect(phone()).toBe(true);
  media.matches = false;
  media.dispatchEvent(new Event("change"));
  expect(phone()).toBe(false);
});
