import type { SessionUsageTimePoint } from "@openclaw-src/shared/session-usage-timeseries-types.ts";
import {
  completePanelRefresh,
  createPanelRefreshStatus,
} from "@ui/components/panel-refresh-status-state.ts";
import { prepareUsageDateRange } from "@ui/pages/usage/helpers.ts";
import type { UsageDetailPresentation } from "@ui/pages/usage/usage-state-types.ts";
import { usageTotals } from "../state/testing/usage-fixture";
import { all, key, mountPart, one, text, texts } from "../testing/mount-part";
import { TimeSeries, type TimeSeriesRange } from "./time-series";
import { timeSeriesView } from "./time-series.model";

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
const at = (...timestamps: number[]) => timestamps.map((timestamp) => point({ timestamp }));

function derive(
  points: SessionUsageTimePoint[] | null,
  presentation: Partial<UsageDetailPresentation> = {},
  filters: Partial<Parameters<typeof prepareUsageDateRange>[0]> = {},
  failed = false,
) {
  return timeSeriesView({
    series: points && { points },
    failed,
    presentation: {
      timeSeriesMode: "per-turn",
      timeSeriesBreakdownMode: "total",
      timeSeriesCursorStart: null,
      timeSeriesCursorEnd: null,
      ...presentation,
    },
    range: prepareUsageDateRange({
      startDate: "",
      endDate: "",
      selectedDays: [],
      timeZone: "utc",
      ...filters,
    }),
    usage: { ...usageTotals(1000, 1), durationMs: 60_000 },
  });
}

async function mount(
  points: SessionUsageTimePoint[],
  initial: Partial<UsageDetailPresentation> = {},
) {
  let presentation = initial;
  const view = derive(points, presentation);
  const rendered = await mountPart(TimeSeries, {
    view,
    status: completePanelRefresh(),
    mode: presentation.timeSeriesMode ?? "per-turn",
    breakdown: presentation.timeSeriesBreakdownMode ?? "total",
  });
  const ranges: TimeSeriesRange[] = [];
  rendered.part.rangeChange.subscribe((range) => {
    ranges.push(range);
    presentation = {
      ...presentation,
      timeSeriesCursorStart: range.start,
      timeSeriesCursorEnd: range.end,
    };
    void rendered.set({ view: derive(points, presentation) });
  });
  const handle = (side: "left" | "right") => one(rendered.root, `.chart-handle-${side}`);
  const chosen = () => ranges.map(({ start, end }) => [start, end]);
  return { ...rendered, ranges, chosen, handle };
}

it.each([
  { name: "ArrowLeft", start: null, end: null, expected: [1000, 3000] },
  { name: "Home", start: 2000, end: 3000, expected: [2000, 2000] },
  { name: "End", start: 2000, end: 3000, expected: [2000, 4000] },
])("moves the end with $name from $start–$end", async ({ name, start, end, expected }) => {
  const { handle, chosen } = await mount(at(1000, 2000, 3000, 4000), {
    timeSeriesCursorStart: start,
    timeSeriesCursorEnd: end,
  });
  const slider = handle("right");
  expect(slider.getAttribute("role")).toBe("slider");
  expect(slider.tabIndex).toBe(0);
  expect(slider.getAttribute("aria-label")).toBe("Range end");
  expect(key(slider, name)).toBe(true);
  expect(chosen()).toEqual([expected]);
  expect(key(slider, "x")).toBe(false);
});

it("keeps the focused handle while the range changes, and resets it", async () => {
  const { root, handle, chosen, settle } = await mount(at(1000, 2000, 3000, 4000));
  expect(text(root, ".timeseries-summary")).toBe("4 msgs · 400 · $0.40");
  const slider = handle("left");
  slider.focus();
  for (const timestamp of [2000, 3000]) {
    key(slider, "ArrowRight");
    await settle();
    expect(handle("left")).toBe(slider);
    expect(document.activeElement).toBe(slider);
    expect(slider.getAttribute("aria-valuenow")).toBe(String(timestamp));
    expect(chosen().at(-1)).toEqual([timestamp, 4000]);
  }
  expect(all(root, ".ts-bar.dimmed")).toHaveLength(2);
  expect(text(root, ".timeseries-summary")).toContain("200 · $0.20");
  const reset = all(root, "cds-button").find((button) => button.textContent.trim() === "Reset")!;
  reset.click();
  await settle();
  expect(chosen().at(-1)).toEqual([null, null]);
  expect(all(root, ".ts-bar.dimmed")).toHaveLength(0);
  expect(document.activeElement).toBe(slider);
});

it("follows the pointer from where it took the handle, until it lets go", async () => {
  const points = at(1000, 2000, 3000, 4000);
  const { root, handle, ranges, chosen, settle } = await mount(points);
  vi.spyOn(one<SVGSVGElement>(root, "svg"), "getBoundingClientRect").mockReturnValue(
    new DOMRect(100, 0, 400, 160),
  );
  // jsdom has no pointer with this id.
  const capture = vi.spyOn(HTMLElement.prototype, "setPointerCapture").mockReturnValue();
  onTestFinished(() => capture.mockRestore());
  const send = (type: string, clientX: number, init: PointerEventInit = {}) =>
    handle("left").dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, clientX, ...init }),
    );
  // The plot begins at 100 px, and each of the four points has 100 px.
  send("pointerdown", 104, { button: 2 });
  send("pointermove", 300);
  expect(ranges).toEqual([]);

  expect(send("pointerdown", 104)).toBe(false);
  expect(capture).toHaveBeenCalledExactlyOnceWith(7);
  expect(document.activeElement).toBe(handle("left"));
  send("pointermove", 104 + 100);
  await settle();
  send("pointermove", 104 + 100, { pointerId: 8 });
  send("pointermove", 104 + 1000);
  await settle();
  expect(chosen()).toEqual([
    [2000, 4000],
    [4000, 4000],
  ]);
  expect(ranges[0]!.series.points).toBe(points);
  send("pointerup", 104 + 1000);
  send("pointermove", 104);
  expect(ranges).toHaveLength(2);
});

it("stacks a turn by type and explains the parts", async () => {
  const { root, part, set } = await mount(at(1000, 2000), { timeSeriesBreakdownMode: "by-type" });
  const changes: string[] = [];
  part.modeChange.subscribe((mode) => changes.push(mode));
  part.breakdownChange.subscribe((breakdown) => changes.push(breakdown));
  expect(all(root, ".ts-bar")).toHaveLength(8);
  expect(texts(root, ".timeseries-breakdown .legend-item")).toEqual([
    "Output 80",
    "Input 60",
    "Cache write 20",
    "Cache read 40",
  ]);
  expect(text(root, ".cost-breakdown-total")).toBe("Total: 200");
  for (const button of all(root, "app-settings-segmented-buttons button")) {
    if (button.getAttribute("aria-pressed") === "false") {
      button.click();
    }
  }
  expect(changes).toEqual(["cumulative", "total"]);
  await set({ mode: "cumulative", view: derive(at(1000, 2000), { timeSeriesMode: "cumulative" }) });
  expect(all(root, "app-settings-segmented-buttons")).toHaveLength(1);
  expect(root.querySelector(".timeseries-breakdown")).toBeNull();
});

it("says why there is no chart", async () => {
  const { root, set } = await mount([]);
  expect(text(root, ".usage-empty-block")).toBe("No timeline data yet.");
  await set({ view: derive(at(1000, 2000), {}, { selectedDays: ["2026-01-01"] }) });
  expect(text(root, ".usage-empty-block")).toBe("No data in this range.");
  await set({ status: createPanelRefreshStatus(), loading: true });
  expect(text(root, '.usage-empty-block[role="status"]')).toBe("Loading usage…");
  await set({
    loading: false,
    view: derive(null, {}, {}, true),
    status: { ...createPanelRefreshStatus(), error: "timeline unavailable" },
  });
  expect(root.querySelector(".usage-empty-block")).toBeNull();
  expect(text(root, ".usage-detail-error--timeline")).toContain(
    "Couldn’t load usage over time. Try again. timeline unavailable",
  );
});

it("never shows an invalid date", async () => {
  const { root } = await mount(at(8_640_000_000_000_001, 8_640_000_000_000_002));
  expect(root.textContent).not.toContain("Invalid Date");
  expect(all(root, ".ts-bar")).toHaveLength(2);
});

it("tells unknown, partly known and free costs apart", async () => {
  const points = [
    point({ timestamp: 1000, cost: 0, costPartial: true }),
    point({ timestamp: 2000, cost: 0.001, costPartial: true }),
    point({ timestamp: 3000, cost: 0 }),
  ];
  const { root } = await mount(points);
  const labels = () => all(root, ".ts-bar").map((bar) => bar.getAttribute("aria-label"));
  expect(labels()[0]).toContain("Unpriced");
  expect(labels()[0]).not.toContain("$0");
  expect(labels()[1]).toContain("$0.0010 (Partial results)");
  expect(labels()[2]).not.toContain("Partial");
  const cumulative = derive(points, { timeSeriesMode: "cumulative" });
  expect(cumulative.chart!.bars[2]!.label).toContain("300 tokens · $0.0010 (Partial results)");
});

it("adds up a part of the time, whichever end is first", () => {
  const points = [point({ timestamp: 1000, totalTokens: 50 }), point({ timestamp: 2000 })];
  const view = derive(points, { timeSeriesCursorStart: 2000, timeSeriesCursorEnd: 1000 });
  expect(view.interval).toMatchObject({ totalTokens: 150, durationMs: 1000, firstActivity: 1000 });
  expect(view.interval?.totalCost).toBeCloseTo(0.2);
  const outside = derive(points, { timeSeriesCursorStart: 3000, timeSeriesCursorEnd: 4000 });
  expect(outside.interval).toBeNull();
});
