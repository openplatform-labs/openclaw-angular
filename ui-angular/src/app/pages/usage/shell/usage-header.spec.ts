import { formatIsoDate } from "@ui/pages/usage/helpers.ts";
import type { UsageFilterState, UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { usageTotals } from "../state/testing/usage-fixture";
import { fakeStore, gatewayContext } from "../testing/fake-store";
import { all, mountPart, one, text, texts } from "../testing/mount-part";
import { UsageHeader } from "./usage-header";

const today = formatIsoDate(new Date(), "local");
const session = (key: string, label?: string): UsageSessionEntry => ({
  key,
  label,
  usage: usageTotals(1),
});

async function mount(
  filters: Partial<UsageFilterState> = {},
  {
    phone = false,
    prepare,
  }: {
    phone?: boolean;
    prepare?: (store: ReturnType<typeof fakeStore>) => void;
  } = {},
) {
  const store = fakeStore();
  store.filters.update((current) => ({ ...current, timeZone: "local", ...filters }));
  prepare?.(store);
  const view = await mountPart(UsageHeader, { phone }, [
    ...store.providers,
    { provide: APPLICATION_CONTEXT, useValue: gatewayContext() },
  ]);
  return { ...view, store };
}

const presets = (root: ParentNode) => all<HTMLButtonElement>(root, ".usage-presets button");
const pressed = (root: ParentNode) => texts(root, '.usage-presets [aria-pressed="true"]');

it("applies a preset and keeps its focus", async () => {
  const { root, store, settle } = await mount();
  expect(pressed(root)).toEqual([]);
  const week = presets(root)[1]!;
  week.focus();
  week.click();
  await settle();
  const { startDate, endDate } = store.filters();
  expect(endDate).toBe(today);
  expect((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000).toBe(6);
  expect(pressed(root)).toEqual(["7d"]);
  expect(document.activeElement).toBe(week);
  week.click();
  expect(store.changeDates).toHaveBeenCalledTimes(2);
  presets(root).at(-1)!.click();
  await settle();
  expect(store.filters().startDate).toBe("1970-01-01");
  expect(pressed(root)).toEqual(["All"]);
});

it("sends one edited date when the field is done with it", async () => {
  const { root, store } = await mount();
  const [start, end] = all<HTMLInputElement>(root, ".usage-date-input");
  expect([start, end].map((field) => field!.getAttribute("aria-label"))).toEqual([
    "Start date",
    "End date",
  ]);
  start!.value = "2026-07-30";
  start!.dispatchEvent(new Event("change", { bubbles: true }));
  expect(store.changeDates).toHaveBeenCalledExactlyOnceWith({ startDate: "2026-07-30" });
});

it("shows the totals and why a cost is not complete", async () => {
  const { root, store, settle } = await mount();
  expect(texts(root, ".usage-metric-badge strong")).toEqual(["—", "—", "—"]);
  const partial = usageTotals(1000, 10, { missingCostEntries: 1 });
  store.report.displayTotals.set(partial);
  store.report.displaySessionCount.set(1234);
  await settle();
  expect(texts(root, ".usage-metric-badge strong")).toEqual(["1.0K", "$10.00", "1,234"]);
  const hint = one(root, "#usage-summary-hint-cost");
  hint.click();
  expect(document.activeElement).toBe(hint);
  await settle();
  expect(document.body.textContent).toContain("Some usage has no cost data.");
  store.report.displayTotals.set({ ...partial, totalCost: 0.0260781 });
  await settle();
  expect(texts(root, ".usage-metric-badge strong")[1]).toBe("$0.03");
  expect(one(root, "#usage-summary-hint-cost")).toBe(hint);
  store.report.displayTotals.set({ ...partial, missingCostEntries: 0 });
  await settle();
  expect(root.querySelector("#usage-summary-hint-cost")).toBeNull();
});

it("keeps the place of the partial notice", async () => {
  const { root, store, settle } = await mount();
  const notice = one(root, ".usage-partial-notice");
  expect(notice.classList.contains("usage-partial-notice--off")).toBe(true);
  store.cacheRefresh.set("retrying");
  await settle();
  expect(one(root, ".usage-partial-notice")).toBe(notice);
  expect(notice.classList.contains("usage-partial-notice--off")).toBe(false);
  const chip = one(notice, "button");
  chip.focus();
  await settle();
  expect(document.body.textContent).toContain("Totals may be incomplete");
  store.cacheRefresh.set("failed");
  await settle();
  expect(text(root, ".usage-cache-warning")).toContain("Automatic checks paused");
});

it("shows errors and warnings of the query, but not the partial notice twice", async () => {
  const { root, store, settle } = await mount(
    {},
    {
      prepare: (fake) => {
        fake.partialNotice.set("Narrow the date range.");
        fake.queryWarnings.set(["Narrow the date range.", "Unknown filter: foo", "Invalid number"]);
        fake.error.set("usage failed");
      },
    },
  );
  expect(texts(root, ".usage-callout")).toEqual([
    expect.stringContaining("Unknown filter: foo · Invalid number"),
    expect.stringContaining("usage failed"),
  ]);
  store.queryWarnings.set(["Narrow the date range."]);
  store.error.set(null);
  await settle();
  expect(texts(root, ".usage-callout")).toEqual([]);
});

it("exports in three formats, and none while a report is prepared", async () => {
  const { root, store, settle } = await mount();
  const trigger = one<HTMLButtonElement>(root, ".usage-export");
  const items = () => all<HTMLButtonElement>(root, ".usage-export-menu [role='menuitem']");
  for (const [index, format] of ["sessions-csv", "daily-csv", "json"].entries()) {
    trigger.click();
    await settle();
    items()[index]!.click();
    expect(store.export).toHaveBeenLastCalledWith(format);
    await settle();
  }
  store.report.canExport.set({ sessionsCsv: false, dailyCsv: false, json: false });
  store.exporting.set(true);
  await settle();
  expect(trigger.getAttribute("aria-busy")).toBe("true");
  expect(items().map((item) => item.disabled)).toEqual([true, true, true]);
});

it("names selected days and sessions in chips, in this order, and clears them", async () => {
  const name = "Fix the flaky deployment test";
  const { root, store, settle } = await mount(
    { selectedDays: ["2026-05-14"], selectedSessions: ["agent:main:one"] },
    { prepare: (fake) => fake.sessions.set([session("agent:main:one", name)]) },
  );
  expect(texts(root, ".filter-chip-label")).toEqual([
    "Days: 2026-05-14",
    "Session: Fix the flaky deploy…",
  ]);
  const [days, sessions] = all(root, ".filter-chip");
  expect(days!.getAttribute("title")).toBeNull();
  expect(sessions!.getAttribute("title")).toBe(name);
  const remove = (chip: Element) => one(chip, "button");
  expect(remove(days!).getAttribute("aria-label")).toBe("Remove days filter");
  expect(remove(sessions!).getAttribute("aria-label")).toBe("Remove session filter");
  remove(days!).click();
  expect(store.clearDays).toHaveBeenCalledOnce();
  remove(sessions!).click();
  expect(store.clearSessions).toHaveBeenCalledOnce();
  one(root, ".active-filters cds-button").click();
  expect(store.clearSelections).toHaveBeenCalledOnce();
  store.filters.update((filters) => ({
    ...filters,
    selectedDays: ["2026-05-14", "2026-05-15"],
    selectedSessions: ["agent:main:one", "agent:main:two"],
  }));
  await settle();
  expect(texts(root, ".filter-chip-label")).toEqual(["Days: 2 days", "Session: 2 sessions"]);
  expect(root.textContent).not.toContain("agent:main:");
});

it("cuts the name of a session between characters", async () => {
  const label = `${"a".repeat(19)}🚀${"b".repeat(28)}🚀tail`;
  const { root } = await mount(
    { selectedSessions: ["agent:main:emoji"] },
    { prepare: (fake) => fake.sessions.set([session("agent:main:emoji", label)]) },
  );
  expect(text(root, ".filter-chip-label")).toContain(`${"a".repeat(19)}…`);
  expect(one(root, ".filter-chip").title).toBe(label);
});

it.each<[string, Partial<UsageFilterState>, boolean]>([
  ["a preset range", {}, false],
  ["a custom range", { startDate: "2020-01-01", endDate: "2020-01-02" }, true],
  ["an identity", { creatorKey: "creator" }, true],
  ["the instance scope", { scope: "instance" }, false],
  ["a query", { query: "model:a", queryDraft: "model:a" }, true],
])("marks the filter button of a phone for %s", async (_name, filters, active) => {
  const { root } = await mount({ startDate: today, endDate: today, ...filters }, { phone: true });
  const trigger = one(root, ".usage-filter-sheet__trigger");
  expect(trigger.classList.contains("active")).toBe(active);
  expect(root.querySelector(".usage-filter-menu")).toBeNull();
  expect(root.querySelector(".usage-export")).toBeNull();
});

it("keeps selections, parts of the query and the number of matches on the page of a phone", async () => {
  const query = "tool:mcp__plugin_github_github__add_comment_to_pending_review";
  const { root, store, settle } = await mount(
    { selectedDays: ["2026-05-14"], query, queryDraft: query },
    {
      phone: true,
      prepare: (fake) => {
        fake.report.hasData.set(true);
        fake.sessions.set([session("one"), session("two")]);
      },
    },
  );
  expect(text(root, ".filter-chip")).toContain("2026-05-14");
  const chip = one(root, ".usage-query-chip");
  expect(chip.textContent.replaceAll("\u00ad", "")).toContain(query.slice(0, -12));
  expect(text(root, ".usage-query-count")).toBe("2 of 2 sessions match");
  const remove = one(chip, "button");
  expect(remove.getAttribute("aria-label")).toBe(`Remove filter: ${query}`);
  remove.click();
  await settle();
  expect(store.filters().queryDraft.trim()).toBe("");
});
