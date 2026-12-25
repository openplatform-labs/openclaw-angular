import type { UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";
import { usageTotals } from "../state/testing/usage-fixture";
import { fakeStore } from "../testing/fake-store";
import { all, mountPart, one, text, texts, useLocale } from "../testing/mount-part";
import { SessionsGrid } from "./sessions-grid";

const session = (key: string, tokens = 100): UsageSessionEntry => ({
  key,
  label: key,
  agentId: "main",
  usage: usageTotals(tokens),
});
const page = (overrides: Partial<{ offset: number; limit: number; total: number }> = {}) => {
  const store = fakeStore();
  type Page = NonNullable<ReturnType<typeof store.report.sessionPage>>;
  return { offset: 0, limit: 50, total: 2, ...overrides } as Page;
};

async function mount(sessions: UsageSessionEntry[]) {
  const store = fakeStore();
  store.sessions.set(sessions);
  const view = await mountPart(SessionsGrid, {}, store.providers);
  return {
    ...view,
    store,
    buttons: () => all<HTMLButtonElement>(view.root, ".session-bar-selection"),
  };
}

const button = (root: ParentNode, label: string) =>
  all(root, "cds-button").find((entry) => entry.textContent.trim() === label);
const isDisabled = (element: Element | undefined) =>
  (element as (Element & { disabled?: boolean }) | undefined)?.disabled;

it("changes the order at the gateway and keeps the rows until it answers", async () => {
  const { root, store, settle } = await mount([session("Alpha"), session("Beta")]);
  const select = one(root, "cds-select");
  select.dispatchEvent(
    new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: "Cost" } }),
  );
  expect(store.changeDisplay).toHaveBeenLastCalledWith({ sessionSort: "cost" });
  expect(text(root, ".session-bar-title")).toBe("Alpha");
  const direction = one(root, ".sessions-sort-direction");
  const descending = direction.getAttribute("aria-label");
  direction.click();
  await settle();
  expect(store.changeDisplay).toHaveBeenLastCalledWith({ sessionSortDir: "asc" });
  expect(direction.getAttribute("aria-label")).not.toBe(descending);
  store.sessions.set([session("Beta"), session("Alpha")]);
  await settle();
  expect(text(root, ".session-bar-title")).toBe("Beta");
  expect(root.querySelector("cds-select")).toBe(select);
});

it("updates kept rows and selects ranges in the order that is shown", async () => {
  const { root, store, settle, buttons } = await mount([session("Alpha"), session("Beta")]);
  const first = buttons()[0]!;
  first.focus();
  store.filters.update((filters) => ({ ...filters, selectedSessions: ["Alpha", "Beta"] }));
  store.selectedRows.set([session("Alpha"), session("Beta")]);
  store.display.update((display) => ({ ...display, chartMode: "cost" }));
  await settle();
  expect(buttons()[0]).toBe(first);
  expect(document.activeElement).toBe(first);
  expect(first.getAttribute("aria-pressed")).toBe("true");
  expect(texts(root, ".session-bar-value")).toEqual(["$0.00", "$0.00", "$0.00", "$0.00"]);
  expect(text(root, ".sessions-selected-group .sessions-card-count")).toContain("2");
  button(root, "Clear selection")!.click();
  expect(store.clearSessions).toHaveBeenCalledOnce();

  store.selectedRows.set([]);
  store.sessions.set([
    session("Beta"),
    { ...session("Alpha", 250), label: "Renamed", channel: "web" },
  ]);
  store.display.update((display) => ({ ...display, chartMode: "tokens" }));
  await settle();
  expect(buttons()[1]).toBe(first);
  expect(text(first, ".session-bar-title")).toBe("Renamed");
  expect(text(first, ".session-bar-meta")).toContain("web");
  const row = first.closest(".session-bar-row")!;
  expect(text(row, ".session-bar-value")).toBe("250");
  first.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
  expect(store.selectSession).toHaveBeenCalledExactlyOnceWith("Alpha", true, ["Beta", "Alpha"]);
  one(row, ".session-bar-value").click();
  expect(store.selectSession).toHaveBeenLastCalledWith("Alpha", false, ["Beta", "Alpha"]);
  store.selectSession.mockClear();
  one(row, "app-copy-button button").click();
  expect(store.selectSession).not.toHaveBeenCalled();
});

it.each([
  { cost: 0, missing: 1, expected: "Unpriced" },
  { cost: 0.22, missing: 1, expected: "$0.22 (Partial results)" },
  { cost: 0, missing: 0, expected: "$0.00" },
])(
  "labels a session of $cost with $missing missing prices",
  async ({ cost, missing, expected }) => {
    const entry = {
      ...session("Alpha"),
      usage: usageTotals(1, cost, { missingCostEntries: missing }),
    };
    const { root, store, settle } = await mount([entry]);
    store.display.update((display) => ({ ...display, chartMode: "cost" }));
    await settle();
    expect(text(root, ".session-bar-value")).toBe(expected);
  },
);

it("translates the facts of a row without replacing it", async () => {
  const entry = { ...session("Alpha"), usage: { ...usageTotals(100), durationMs: 60_000 } };
  const { root, settle } = await mount([entry]);
  const row = one(root, ".session-bar-row");
  expect(text(row, ".session-bar-meta")).toContain("1m");
  await useLocale("de");
  await settle();
  expect(one(root, ".session-bar-row")).toBe(row);
  const minute = { style: "unit", unit: "minute", unitDisplay: "narrow" } as const;
  expect(text(row, ".session-bar-meta")).toContain(new Intl.NumberFormat("de", minute).format(1));
});

it("starts with ten sessions and shows the whole page on request", async () => {
  const { root, buttons, settle } = await mount(
    Array.from({ length: 12 }, (_, index) => session(`S${index + 1}`)),
  );
  expect(buttons()).toHaveLength(10);
  const toggle = one<HTMLButtonElement>(root, ".sessions-show-all");
  expect(toggle.textContent.trim()).toBe("Show all 12");
  toggle.click();
  await settle();
  expect(buttons()).toHaveLength(12);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(toggle.textContent.trim()).toBe("Show top 10");
});

it("goes through the pages of the gateway", async () => {
  const { root, store, settle } = await mount([session("Alpha")]);
  expect(button(root, "Previous")).toBeUndefined();
  store.report.sessionPage.set(page({ offset: 20, limit: 50, total: 100 }));
  store.totalSessions.set(1100);
  await settle();
  expect(text(root, ".sessions-card-count")).toContain("1,100");
  button(root, "Previous")!.click();
  expect(store.changePage).toHaveBeenLastCalledWith(0);
  button(root, "Next")!.click();
  expect(store.changePage).toHaveBeenLastCalledWith(70);
  store.report.sessionPage.set(page({ offset: 0, limit: 50, total: 50 }));
  await settle();
  expect([button(root, "Previous"), button(root, "Next")].map(isDisabled)).toEqual([true, true]);
  store.report.sessionPage.set(page({ offset: 50, limit: 50, total: 200 }));
  store.loading.set(true);
  await settle();
  expect([button(root, "Previous"), button(root, "Next")].map(isDisabled)).toEqual([true, true]);
});

it("returns to the row whose details close", async () => {
  const { root, store, settle, buttons } = await mount([session("First"), session("Second")]);
  const row = buttons()[1]!;
  row.focus();
  row.click();
  store.report.detailSession.set(session("Second"));
  await settle();
  expect(one(root, "aside").getAttribute("aria-label")).toBeTruthy();
  expect(text(root, ".session-detail-title")).toBe("Second");
  const close = one(root, ".session-detail-close");
  close.focus();
  close.click();
  expect(store.clearSessions).toHaveBeenCalledOnce();
  store.report.detailSession.set(null);
  await settle();
  expect(root.querySelector("aside")).toBeNull();
  expect(document.activeElement).toBe(row);
});

it("leads to the details on a phone, and back to a row that was replaced", async () => {
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { media, matches: media === "(max-width: 640px)" }),
  );
  onTestFinished(() => void vi.unstubAllGlobals());
  const scrolled: string[] = [];
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (
    this: Element,
  ) {
    scrolled.push(this.className || this.tagName);
  });
  onTestFinished(() => void scroll.mockRestore());
  const { root, store, settle, buttons } = await mount([session("First"), session("Second")]);
  buttons()[0]!.click();
  store.report.detailSession.set(session("First"));
  await settle();
  expect(scrolled).toEqual(["usage-session-detail-column"]);
  store.sessions.set([]);
  await settle();
  store.sessions.set([session("First")]);
  await settle();
  one(root, ".session-detail-close").click();
  store.report.detailSession.set(null);
  await settle();
  expect(scrolled.at(-1)).toContain("session-bar-row");
  expect(document.activeElement).toBe(buttons()[0]);
});
