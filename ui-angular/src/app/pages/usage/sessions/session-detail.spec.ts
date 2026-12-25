import type { SessionUsageTimePoint } from "@openclaw-src/shared/session-usage-timeseries-types.ts";
import {
  completePanelRefresh,
  createPanelRefreshStatus,
} from "@ui/components/panel-refresh-status-state.ts";
import { i18n } from "@ui/i18n/index.ts";
import type {
  SessionLogEntry,
  UsageDetailPresentation,
  UsageFilterState,
  UsageSessionEntry,
} from "@ui/pages/usage/usage-state-types.ts";
import { usageTotals } from "../state/testing/usage-fixture";
import { fakeStore, FILTERS } from "../testing/fake-store";
import { all, key, mountPart, one, text, texts, useLocale } from "../testing/mount-part";
import { SessionDetail } from "./session-detail";

const point = (overrides: Partial<SessionUsageTimePoint> = {}): SessionUsageTimePoint => ({
  timestamp: 1000,
  totalTokens: 100,
  cost: 0.1,
  input: 30,
  output: 40,
  cacheRead: 20,
  cacheWrite: 10,
  cumulativeTokens: 100,
  cumulativeCost: 0.1,
  ...overrides,
});
const log = (
  timestamp: number,
  role: SessionLogEntry["role"],
  content: string,
): SessionLogEntry => ({ timestamp, role, content });
const toolUsage = (read = 4, exec = 3) => ({
  totalCalls: read + exec,
  uniqueTools: 2,
  tools: [
    { name: "read", count: read },
    { name: "exec", count: exec },
  ],
});

function session(): UsageSessionEntry & { usage: NonNullable<UsageSessionEntry["usage"]> } {
  return {
    key: "agent:main:detail",
    label: "Detail session",
    usage: {
      ...usageTotals(1000, 1, { input: 300, output: 400, cacheRead: 200, cacheWrite: 100 }),
      durationMs: 60_000,
      firstActivity: 0,
      lastActivity: 60_000,
      messageCounts: { total: 10, user: 5, assistant: 5, toolCalls: 0, toolResults: 0, errors: 0 },
    },
  };
}

type Setup = {
  start?: number | null;
  end?: number | null;
  mode?: UsageDetailPresentation["timeSeriesMode"];
  breakdown?: UsageDetailPresentation["timeSeriesBreakdownMode"];
  filters?: Partial<UsageFilterState>;
  logs?: SessionLogEntry[] | null;
  session?: UsageSessionEntry;
  prepare?: (store: ReturnType<typeof fakeStore>) => void;
};

async function mount(points: SessionUsageTimePoint[], setup: Setup = {}) {
  const store = fakeStore();
  store.filters.set({ ...FILTERS, startDate: "", endDate: "", ...setup.filters });
  store.timeSeries.set({ points });
  store.sessionLogs.set(setup.logs === undefined ? [] : setup.logs);
  store.detailView.set({
    timeSeriesMode: setup.mode ?? "per-turn",
    timeSeriesBreakdownMode: setup.breakdown ?? "total",
    timeSeriesCursorStart: setup.start ?? null,
    timeSeriesCursorEnd: setup.end ?? null,
  });
  setup.prepare?.(store);
  const view = await mountPart(
    SessionDetail,
    { session: setup.session ?? session() },
    store.providers,
  );
  return { ...view, store };
}

const summary = (root: ParentNode) =>
  all(root, ".session-summary-card").map((card) => ({
    value: text(card, ".session-summary-value"),
    meta: text(card, ".session-summary-meta"),
  }));
const tools = (root: ParentNode) =>
  all(root, ".usage-list-item").map((item) => [
    text(item, ".usage-list-label"),
    text(item, ".usage-list-value"),
  ]);
const barLabels = (root: ParentNode) =>
  all(root, ".ts-bar").map((bar) => bar.getAttribute("aria-label"));

afterEach(() => {
  vi.restoreAllMocks();
});

it.each([
  { label: "total-only reports", input: 0, output: 0, byType: "0" },
  { label: "partially categorized reports", input: 30, output: 40, byType: "140" },
])("keeps reported totals when selecting $label", async ({ input, output, byType }) => {
  const { root, settle } = await mount(
    [1000, 2000, 3000].map((timestamp) =>
      point({ timestamp, totalTokens: 150, input, output, cacheRead: 0, cacheWrite: 0 }),
    ),
    { breakdown: "by-type" },
  );
  expect(text(root, ".timeseries-summary")).toContain("450");
  key(one(root, ".chart-handle-left"), "ArrowRight");
  await settle();
  expect(text(root, ".session-detail-stats")).toContain("300 tokens (filtered)");
  expect(text(root, ".timeseries-summary")).toContain("300");
  expect(text(root, ".timeseries-breakdown .cost-breakdown-total")).toBe(`Total: ${byType}`);
});

it("filters by the selected day in the chosen time zone, up to its last millisecond", async () => {
  const offset = 8 * 60 * 60 * 1000;
  for (const [local, utc] of [
    ["getFullYear", "getUTCFullYear"],
    ["getMonth", "getUTCMonth"],
    ["getDate", "getUTCDate"],
  ] as const) {
    vi.spyOn(Date.prototype, local).mockImplementation(function (this: Date) {
      return new Date(this.getTime() + offset)[utc]();
    });
  }
  const points = [
    point({ timestamp: Date.parse("2026-05-13T18:00:00.000Z") }),
    point({ timestamp: Date.parse("2026-05-13T23:59:59.999Z") }),
  ];
  const day = "2026-05-13";
  const filters = { startDate: day, endDate: day, selectedDays: [day] };
  const { root, store, settle } = await mount(points, { filters: { ...filters, timeZone: "utc" } });
  expect(all(root, ".ts-bar")).toHaveLength(2);
  store.filters.set({ ...store.filters(), timeZone: "local" });
  await settle();
  expect(all(root, ".ts-bar")).toHaveLength(0);
  expect(all(root, "app-usage-time-series .usage-empty-block")).toHaveLength(1);
});

it("keeps the totals of a part on the selected days", async () => {
  const start = Date.parse("2026-05-13T12:00:00Z");
  const middle = Date.parse("2026-05-14T12:00:00Z");
  const end = Date.parse("2026-05-15T12:00:00Z");
  const { root, settle } = await mount(
    [
      point({ timestamp: start }),
      point({ timestamp: middle, totalTokens: 900, cost: 9, costPartial: true }),
      point({ timestamp: end, totalTokens: 200, cost: 0.2 }),
    ],
    {
      start,
      end,
      mode: "cumulative",
      filters: {
        startDate: "2026-05-13",
        endDate: "2026-05-15",
        selectedDays: ["2026-05-13", "2026-05-15"],
        timeZone: "utc",
      },
      logs: [
        log(start, "assistant", "[Tool: read]\nSelected May 13"),
        log(middle, "assistant", "[Tool: exec]\nDeselected May 14"),
        log(end / 1000, "assistant", "[Tool: read]\nSelected May 15"),
        log(0, "user", "Undated entry"),
      ],
    },
  );
  expect(barLabels(root)).toEqual([
    expect.stringContaining("100 tokens"),
    expect.stringContaining("300 tokens"),
  ]);
  expect(text(root, ".timeseries-summary")).toContain("300 · $0.30");
  expect(root.textContent).not.toContain("Partial");
  expect(barLabels(root)[1]).not.toContain("Partial");
  expect(texts(root, ".session-detail-stats > span")).toEqual([
    "300 tokens (filtered)",
    "$0.30 (filtered)",
  ]);
  expect(summary(root)).toMatchObject([{ value: "2" }, { value: "2" }, {}, {}]);

  all(root, "cds-button")
    .find((button) => button.textContent.trim() === "Reset")!
    .click();
  await settle();
  expect(summary(root)[0]!.value).toBe("10");
  expect(text(root, ".timeseries-summary")).toBe("2 msgs · 300 · $0.30");
});

it("counts the messages that are loaded for a part, not those of the session", async () => {
  const start = Date.parse("2026-08-20T12:00:00Z");
  const end = start + 1000;
  const entry = session();
  entry.usage.messageCounts = { ...entry.usage.messageCounts!, toolResults: 4, errors: 2 };
  entry.usage.toolUsage = toolUsage();
  const { root, store, settle } = await mount(
    [
      point({ timestamp: start, input: 10, output: 0, cacheRead: 5, cacheWrite: 2 }),
      point({
        timestamp: end,
        totalTokens: 200,
        cost: 0.2,
        input: 0,
        output: 20,
        cacheRead: 7,
        cacheWrite: 3,
      }),
      point({ timestamp: end + 1000, totalTokens: 300, cost: 0.3 }),
    ],
    {
      start,
      end,
      breakdown: "by-type",
      session: entry,
      logs: [
        log(start - 1000, "user", "Earlier request"),
        log(0, "user", "Undated request"),
        log(start, "assistant", "[Tool: read]"),
        log(start + 250, "toolResult", "First result"),
        log(start + 500, "assistant", "Unmetered update"),
        log(start + 750, "tool", "Second result"),
        log(end, "assistant", "Finished"),
      ],
    },
  );
  expect(text(root, ".session-detail-stats")).toContain("300 tokens");
  expect(root.querySelector(".session-detail-indicator")).not.toBeNull();
  expect(summary(root)).toMatchObject([
    { value: "3", meta: "0 user · 3 assistant Loaded messages · selected interval" },
    {},
    { value: "—", meta: "— tool results" },
    { value: "1s" },
  ]);
  expect(texts(root, ".timeseries-breakdown .legend-item")).toEqual([
    "Output 20",
    "Input 10",
    "Cache write 5",
    "Cache read 12",
  ]);
  expect(text(root, ".timeseries-breakdown .cost-breakdown-total")).toBe("Total: 47");

  store.selectTimeSeriesRange(null, null, null);
  await settle();
  expect(summary(root)).toMatchObject([
    { value: "10", meta: "5 user · 5 assistant" },
    { value: "7", meta: "2 tools used" },
    { value: "2", meta: "4 tool results" },
    {},
  ]);
  expect(tools(root)).toEqual([
    ["read", "4"],
    ["exec", "3"],
  ]);
});

it("does not know the messages of a part whose messages did not load", async () => {
  const start = Date.parse("2026-08-20T12:00:00Z");
  const entry = session();
  entry.usage.toolUsage = toolUsage();
  const { root } = await mount([point({ timestamp: start }), point({ timestamp: start + 1000 })], {
    start,
    end: start + 1000,
    session: entry,
    logs: null,
    prepare: (store) =>
      store.sessionLogsStatus.set({ ...createPanelRefreshStatus(), error: "logs unavailable" }),
  });
  expect(summary(root)).toMatchObject([
    { value: "—", meta: "— Loaded messages · selected interval" },
    { value: "—", meta: "— tools used" },
    {},
    {},
  ]);
  expect(tools(root)).toEqual([
    ["read", "—"],
    ["exec", "—"],
  ]);
});

it("keeps old counts of a part after a failed refresh", async () => {
  const start = Date.parse("2026-08-20T12:00:00Z");
  const { root } = await mount([point({ timestamp: start }), point({ timestamp: start + 1000 })], {
    start,
    end: start + 1000,
    logs: [log(start, "user", "A\u0308"), log(start + 1000, "assistant", "Answer")],
    prepare: (store) =>
      store.sessionLogsStatus.set({
        ...completePanelRefresh(),
        error: "refresh failed",
        stale: true,
      }),
  });
  expect(summary(root)).toMatchObject([
    { value: "2", meta: "1 user · 1 assistant Loaded messages · selected interval" },
    { value: "0" },
    {},
    {},
  ]);
  expect(text(root, ".usage-detail-error--interval-counts")).toContain("Showing last known data");
});

it("counts repeated calls but not the results that name the same tool", async () => {
  const start = Date.parse("2026-08-20T12:00:00Z");
  const end = start + 2000;
  const entry = session();
  entry.usage.toolUsage = toolUsage(1, 1);
  const { root } = await mount(
    [start, end, end + 1000].map((timestamp) => point({ timestamp })),
    {
      start,
      end,
      session: entry,
      logs: [
        log(start, "assistant", "[Tool: read]\n[Tool: read]"),
        log(start + 500, "toolResult", "[Tool: read]\n[Tool Result]\nFirst file"),
        log(start + 1000, "toolResult", "[Tool: read]\n[Tool Result]\nSecond file"),
        log(end, "assistant", "Both files reviewed."),
        log(end + 1000, "assistant", "[Tool: exec]"),
        log(0, "assistant", "[Tool: exec]"),
      ],
    },
  );
  expect(summary(root)[1]).toMatchObject({ value: "2", meta: "1 tools used" });
  expect(tools(root)).toEqual([
    ["read", "2"],
    ["exec", "0"],
  ]);
});

it("falls back to the whole session when no message is in the selected part", async () => {
  const { root } = await mount([point({ timestamp: 1000 })], { start: 3000, end: 4000 });
  expect(text(root, ".session-detail-stats")).toContain("1.0K");
  expect(root.querySelector(".session-detail-indicator")).toBeNull();
});

it("says what failed to load, without buttons of its own", async () => {
  const failed = (error: string) => ({ ...createPanelRefreshStatus(), error });
  const { root } = await mount([], {
    prepare: (store) => {
      store.timeSeriesStatus.set(failed("timeline unavailable"));
      store.sessionLogsStatus.set(failed("logs unavailable"));
      store.contextStatus.set(failed("context unavailable"));
    },
  });
  for (const [kind, message] of [
    ["timeline", "Couldn’t load usage over time. Try again. timeline unavailable"],
    [
      "interval-counts",
      "Couldn’t load interval message and tool counts. Try again. logs unavailable",
    ],
    ["context", "context unavailable"],
  ]) {
    expect(text(root, `.usage-detail-error--${kind}`)).toContain(message);
    expect(root.querySelector(`.usage-detail-error--${kind} button`)).toBeNull();
  }
});

it("keeps loaded details and says that they are old, in every language", async () => {
  const stale = (error: string) => ({ ...completePanelRefresh(), error, stale: true });
  const { root, settle } = await mount([point({ timestamp: 1000 }), point({ timestamp: 2000 })], {
    logs: [log(Number.NaN, "assistant", "undated message")],
    prepare: (store) => {
      store.timeSeriesStatus.set(stale("timeline unavailable"));
      store.sessionLogsStatus.set(stale("logs unavailable"));
    },
  });
  const expectLocale = (locale: string) => {
    const time = new Date(1000).toLocaleString(locale, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    });
    expect(barLabels(root)[0]).toBe(
      `${time} · 100 ${i18n.t("usage.metrics.tokens").toLowerCase()}`,
    );
    expect(all(root, ".usage-detail-error--timeline strong")).toHaveLength(1);
    expect(all(root, ".usage-detail-error--interval-counts strong")).toHaveLength(1);
    expect(root.querySelector(".timeseries-svg")).not.toBeNull();
    expect(root.textContent).toContain(i18n.t("common.staleData"));
  };
  expectLocale("en");
  await useLocale("de");
  await settle();
  expectLocale("de");
});

it("opens the conversation in place, but leaves new tabs to the browser", async () => {
  const { root, store, part } = await mount([], {
    prepare: (fake) => fake.conversationHref.set("/chat/main"),
  });
  const link = one<HTMLAnchorElement>(root, "a[href='/chat/main']");
  const click = (init: MouseEventInit = {}) =>
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
  root.addEventListener("click", (event) => event.preventDefault());
  click({ metaKey: true });
  expect(store.openConversation).not.toHaveBeenCalled();
  click();
  expect(store.openConversation).toHaveBeenCalledOnce();
  const closed = vi.fn();
  part.close.subscribe(closed);
  one(root, ".session-detail-close").click();
  expect(closed).toHaveBeenCalledOnce();
});

it("shortens long names and counts the sessions that this one continues", async () => {
  const start = `${"a".repeat(19)}🚀${"b".repeat(28)}`;
  const label = `${start}🚀tail`;
  const { root } = await mount([], {
    session: { ...session(), label, scope: "family", includedSessionIds: ["one", "two"] },
  });
  expect(text(root, ".session-detail-title")).toBe(`${start}…`);
  expect(one(root, ".session-detail-title span").title).toBe(label);
  expect(text(root, ".usage-lineage-note")).toBe(
    "Historical lineage includes 2 session instances.",
  );
});

function contextFile(name: string, chars: number, native = false) {
  return {
    name,
    path: `/synthetic/${name}`,
    missing: false,
    rawChars: chars,
    ...(native
      ? { injectionStatus: "native_unverified" as const, injectedChars: null, truncated: null }
      : { injectedChars: chars, truncated: false }),
  };
}

it("counts embedded context once and keeps cards and focus when it expands", async () => {
  const contextWeight: NonNullable<UsageSessionEntry["contextWeight"]> = {
    source: "run",
    generatedAt: 0,
    systemPrompt: { chars: 1000, projectContextChars: 200, nonProjectContextChars: 800 },
    skills: {
      promptChars: 200,
      entries: Array.from({ length: 5 }, (_, index) => ({
        name: `skill-${index}`,
        blockChars: (index + 2) * 10,
      })),
    },
    tools: {
      listChars: 100,
      schemaChars: 300,
      entries: [
        { name: "smaller-tool", summaryChars: 40, schemaChars: 100 },
        { name: "larger-tool", summaryChars: 60, schemaChars: 200 },
      ],
    },
    injectedWorkspaceFiles: [
      contextFile("small.md", 50),
      contextFile("large.md", 150),
      contextFile("AGENTS.md", 900, true),
    ],
  };
  const { root, settle, store } = await mount([], {
    prepare: (fake) => fake.contextWeight.set(contextWeight),
  });
  expect(text(root, ".context-total")).toBe("Total: ~325");
  expect(texts(root, ".context-legend .legend-item")).toEqual([
    "Sys ~125",
    "Skills ~50",
    "Tools ~100",
    "Files ~50",
  ]);
  const cards = all(root, ".context-breakdown-card");
  expect(texts(root, ".context-breakdown-title")).toEqual(["Skills (5)", "Tools (2)", "Files (3)"]);
  expect(texts(cards[0]!, ".mono")).toEqual(["skill-4", "skill-3", "skill-2", "skill-1"]);
  expect(texts(cards[1]!, ".mono")).toEqual(["larger-tool", "smaller-tool"]);
  expect(texts(cards[2]!, ".mono")).toEqual(["large.md", "small.md", "AGENTS.md"]);
  expect(texts(cards[2]!, ".muted").at(-1)).toBe("unknown");
  expect(text(cards[0], ".context-breakdown-more")).toContain("1 more");

  const toggle = one<HTMLButtonElement>(root, ".context-breakdown-header button");
  toggle.focus();
  toggle.click();
  await settle();
  expect(store.toggleContextExpanded).toHaveBeenCalledOnce();
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(toggle);
  expect(all(root, ".context-breakdown-card")).toEqual(cards);
  expect(all(cards[0]!, ".context-breakdown-item")).toHaveLength(5);
  expect(root.querySelector(".context-breakdown-more")).toBeNull();
  toggle.click();
  await settle();
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(all(cards[0]!, ".context-breakdown-item")).toHaveLength(4);
});
