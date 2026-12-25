import type { UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";
import { gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import {
  createUsageFixture,
  focusDocument,
  usageDay,
  usageResult,
  usageTotals,
  type UsageHandler,
} from "./state/testing/usage-fixture";
import { all, mountPart, one, text, texts } from "./testing/mount-part";
import { UsagePage } from "./usage.page";

const DAYS = ["2026-08-06", "2026-08-07"];

function session(key: string, provider: string, tokens: number, cost: number): UsageSessionEntry {
  const daily = DAYS.map((date, index) => ({
    ...usageTotals(tokens * (index + 1), cost * (index + 1)),
    date,
    tokens: tokens * (index + 1),
    cost: cost * (index + 1),
  }));
  return {
    key,
    label: key.split(":").at(-1),
    agentId: "main",
    modelProvider: provider,
    model: `${provider}-model`,
    creatorKey: `person:${provider}`,
    createdActor: { type: "human", id: provider, label: `Person ${provider}` },
    updatedAt: Date.parse("2026-08-07T12:00:00Z"),
    usage: {
      ...usageTotals(tokens * 3, cost * 3),
      firstActivity: Date.parse("2026-08-06T12:00:00Z"),
      activityDates: DAYS,
      dailyBreakdown: daily,
      messageCounts: { total: 2, user: 1, assistant: 1, toolCalls: 0, toolResults: 0, errors: 0 },
      modelUsage: [
        {
          provider,
          model: `${provider}-model`,
          count: 1,
          totals: usageTotals(tokens * 3, cost * 3),
        },
      ],
    },
  };
}

const alpha = session("agent:main:alpha", "openai", 100, 1);
const beta = session("agent:main:beta", "anthropic", 200, 2);

function report(sessions = [alpha, beta]) {
  const result = usageResult(sessions);
  const totals = (index: number) =>
    sessions.reduce(
      (sum, entry) => {
        const day = entry.usage!.dailyBreakdown![index]!;
        return { tokens: sum.tokens + day.tokens, cost: sum.cost + day.cost };
      },
      { tokens: 0, cost: 0 },
    );
  result.aggregates.costDaily = DAYS.map((date, index) =>
    usageDay(date, totals(index).tokens, totals(index).cost),
  );
  return result;
}

const answers =
  (usage: () => unknown): UsageHandler =>
  (method) =>
    method === "sessions.usage"
      ? usage()
      : method === "usage.status"
        ? { updatedAt: 1, providers: [] }
        : { points: [], logs: [] };

async function mount(handler: UsageHandler, options?: Parameters<typeof createUsageFixture>[1]) {
  focusDocument();
  const fixture = createUsageFixture(handler, options);
  let source: RoutePageSource | undefined;
  const view = await mountPart(UsagePage, { routeId: "usage" }, [
    { provide: ROUTE_PAGE, useValue: { connect: (next: RoutePageSource) => (source = next) } },
  ]);
  return {
    ...view,
    fixture,
    status: () => source!.status().kind,
    reload: () => source!.reload!(),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-08-07T12:00:00Z") });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("opens with an outline, then shows the report and tells the shell", async () => {
  const pending = Promise.withResolvers<unknown>();
  const { root, status, settle, reload, fixture } = await mount(answers(() => pending.promise));
  expect(status()).toBe("pending");
  expect(one(root, ".usage-loading-card").getAttribute("role")).toBe("status");
  expect(root.querySelector("app-usage-daily-chart")).toBeNull();
  pending.resolve(report());
  await vi.waitFor(async () => {
    await settle();
    expect(root.querySelector(".usage-loading-card")).toBeNull();
  });
  expect(status()).toBe("ready");
  expect(texts(root, ".usage-metric-badge strong")).toEqual(["900", "$9.00", "2"]);
  expect(all(root, ".session-bar-row")).toHaveLength(2);
  expect(root.querySelector(".usage-page")).not.toBeNull();
  const reads = fixture.calls().length;
  void reload();
  await settle();
  expect(fixture.calls().length).toBeGreaterThan(reads);
  expect(status()).toBe("ready");
});

it("works from the charts into the list and back", async () => {
  const { root, settle } = await mount(answers(() => report()));
  await vi.waitFor(async () => {
    await settle();
    expect(all(root, ".usage-creators-table tbody tr")).toHaveLength(2);
  });
  const rows = () =>
    all(root, ".usage-creators-table tbody tr").map((row) => texts(row, "td").slice(0, 2));
  expect(rows()).toEqual([
    ["600", "$6.00"],
    ["300", "$3.00"],
  ]);
  const day = all(root, ".daily-bar-wrapper").at(-2)!;
  expect(day.getAttribute("aria-label")).toContain("August 6");
  day.click();
  await vi.waitFor(async () => {
    await settle();
    expect(rows()).toEqual([
      ["200", "$2.00"],
      ["100", "$1.00"],
    ]);
  });
  expect(text(root, ".filter-chip-label")).toBe("Days: 2026-08-06");
  expect(texts(root, ".usage-metric-badge strong")).toEqual(["300", "$3.00", "2"]);
  const chart = one(root, "app-usage-daily-chart");
  one(root, ".filter-chip button").click();
  await vi.waitFor(async () => {
    await settle();
    expect(texts(root, ".usage-metric-badge strong")).toEqual(["900", "$9.00", "2"]);
  });
  expect(one(root, "app-usage-daily-chart")).toBe(chart);
  one(root, ".session-bar-selection").click();
  await vi.waitFor(async () => {
    await settle();
    expect(root.querySelector(".session-detail-panel")).not.toBeNull();
  });
  expect(text(root, ".filter-chip-label")).toContain("Session:");
});

it("does not fall back to the whole report when nothing matches a query", async () => {
  const { root, settle } = await mount(answers(() => report()));
  await vi.waitFor(async () => {
    await settle();
    expect(all(root, ".session-bar-row")).toHaveLength(2);
  });
  one(root, ".usage-filter-menu__trigger").click();
  await settle();
  const query = one<HTMLInputElement>(root, ".usage-filter-menu__query input");
  query.value = "missing-session";
  query.dispatchEvent(new Event("input", { bubbles: true }));
  await vi.waitFor(async () => {
    await settle();
    expect(all(root, ".session-bar-row")).toHaveLength(0);
  });
  const providers = all(root, ".usage-insight-card").find(
    (card) => text(card, ".usage-insight-title") === "Top providers",
  );
  expect(providers?.textContent).toContain("No provider data yet.");
  expect(providers?.textContent).not.toContain("openai");
  expect(text(root, ".usage-applied-row__count")).toBe("0 of 2");
});

it("offers a refresh for a report without usage and keeps the focus on it", async () => {
  const empty = () => ({ ...usageResult([]), totals: usageTotals(0) });
  let next: Promise<unknown> | undefined;
  const { root, settle, fixture } = await mount(answers(() => next ?? empty()));
  await vi.waitFor(async () => {
    await settle();
    expect(root.querySelector(".usage-empty-state button")).not.toBeNull();
  });
  const button = one(root, ".usage-empty-state button");
  const pending = Promise.withResolvers<unknown>();
  next = pending.promise;
  const reads = fixture.calls().length;
  button.focus();
  button.click();
  await settle();
  expect(fixture.calls()).toHaveLength(reads + 1);
  expect(button.getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(button);
  button.click();
  await settle();
  expect(fixture.calls()).toHaveLength(reads + 1);
  pending.resolve(empty());
  await vi.waitFor(async () => {
    await settle();
    expect(button.getAttribute("aria-disabled")).toBeNull();
  });
  expect(one(root, ".usage-empty-state button")).toBe(button);
  expect(document.activeElement).toBe(button);
});

it("says what failed instead of calling the report empty", async () => {
  const { root, settle } = await mount(
    answers(() => {
      throw new Error("usage failed");
    }),
  );
  await vi.waitFor(async () => {
    await settle();
    expect(text(root, ".usage-callout")).toContain("usage failed");
  });
  expect(root.querySelector(".usage-empty-state")).toBeNull();
  expect(root.querySelector(".usage-loading-card")).toBeNull();
});

it("explains the missing permission and reads nothing", async () => {
  const { root, fixture, status } = await mount(
    answers(() => report()),
    {
      snapshot: { hello: gatewayHello([], ["operator.sessions.read"]) },
    },
  );
  expect(root.querySelector(".usage-page")).toBeNull();
  expect(root.textContent).toContain("doesn’t have read access to usage");
  expect(fixture.calls()).toHaveLength(0);
  expect(status()).toBe("ready");
});

const metrics = (root: ParentNode) => texts(root, ".usage-metric-badge strong");

it("says for each selected session whether its cost is complete", async () => {
  const unpriced = session("agent:main:gamma", "openai", 50, 0);
  Object.assign(unpriced.usage!, { missingCostEntries: 2 });
  const { root, settle } = await mount(answers(() => report([alpha, beta, unpriced])));
  const shows = (cost: string, hint: boolean) =>
    vi.waitFor(async () => {
      await settle();
      expect(metrics(root)[1]).toBe(cost);
      expect(root.querySelector("#usage-summary-hint-cost") !== null).toBe(hint);
    });
  const toggle = (name: string) =>
    all(root, ".session-bar-row")
      .find((row) => row.textContent.includes(name))!
      .querySelector<HTMLElement>(".session-bar-selection")!
      .click();
  await shows("$9.00", true);
  for (const [name, cost, hint] of [
    ["alpha", "$3.00", false],
    ["gamma", "Unpriced", true],
  ] as const) {
    toggle(name);
    await shows(cost, hint);
    one(root, ".filter-chip button").click();
    await shows("$9.00", true);
  }
});

it("counts every session of the report, not only those of the visible page", async () => {
  const sessions = Array.from({ length: 60 }, (_, index) =>
    session(`agent:main:s${index}`, index % 2 ? "openai" : "anthropic", 100, 1),
  );
  const { root, settle } = await mount(answers(() => report(sessions)));
  const people = () =>
    all(root, ".usage-creators-table tbody tr").map((row) => texts(row, "td").at(-1));
  await vi.waitFor(async () => {
    await settle();
    expect(people()).toEqual(["30", "30"]);
  });
  expect(root.textContent).toContain("50 shown · 60 total");
  expect(metrics(root)).toEqual(["18.0K", "$180.00", "60"]);
  expect(text(root, ".usage-summary-value")).toBe("120");
  all(root, ".daily-bar-wrapper").at(-2)!.click();
  await vi.waitFor(async () => {
    await settle();
    expect(metrics(root)).toEqual(["6.0K", "$60.00", "60"]);
  });
  expect(people()).toEqual(["30", "30"]);
});

it("takes the throughput from the turns of the selected day", async () => {
  const timed = (timedTokens: number, timedCost: number, count = 1) => ({
    count,
    avgMs: 60_000,
    p95Ms: 60_000,
    minMs: 60_000,
    maxMs: 60_000,
    timedMs: 60_000 * count,
    timedTokens,
    timedCost,
  });
  const entry = session("agent:main:timed", "openai", 100, 1);
  Object.assign(entry.usage!, {
    latency: timed(6000, 0.6, 2),
    dailyLatency: [
      { date: DAYS[0], ...timed(1000, 0.1) },
      { date: DAYS[1], ...timed(5000, 0.5) },
    ],
  });
  const { root, settle } = await mount(answers(() => report([entry])));
  const shows = (speed: string, cost: string) =>
    vi.waitFor(async () => {
      await settle();
      const card = root
        .querySelector("#usage-summary-hint-throughput")
        ?.closest(".usage-summary-card");
      expect(text(card, ".usage-summary-value")).toBe(speed);
      expect(text(card, ".usage-summary-sub")).toBe(cost);
    });
  await shows("3.0K tok/min", "$0.30 / min");
  all(root, ".daily-bar-wrapper").at(-2)!.click();
  await shows("1.0K tok/min", "$0.10 / min");
});
