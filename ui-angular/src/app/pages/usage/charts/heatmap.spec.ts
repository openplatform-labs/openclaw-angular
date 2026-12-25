import { i18n } from "@ui/i18n/index.ts";
import { usageDay } from "../state/testing/usage-fixture";
import { all, countDateFormats, mountPart, text, useLocale } from "../testing/mount-part";
import { UsageHeatmap } from "./heatmap";

const mount = (daily: ReturnType<typeof usageDay>[], startDate: string, endDate: string) =>
  mountPart(UsageHeatmap, { daily, startDate, endDate });
const cells = (root: ParentNode) => all<SVGRectElement>(root, ".usage-heatmap__cell");
const label = (cell: Element | undefined) => cell?.getAttribute("data-tooltip");
const at = (cell: Element | undefined) => ["x", "y"].map((name) => cell?.getAttribute(name));
const fullDate = (date: string, locale?: string) =>
  new Intl.DateTimeFormat(locale, {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));

describe("UsageHeatmap", () => {
  it("leaves short ranges to the daily chart", async () => {
    const { root } = await mount([usageDay("2026-08-01", 20)], "2026-08-01", "2026-08-01");
    expect(root.querySelector(".usage-heatmap__svg")).toBeNull();
  });

  it.each(["2025-07-11", "1970-01-01"])(
    "shows at most the last 364 days of a range from %s, in weeks from Sunday",
    async (start) => {
      const { root } = await mount([usageDay("2026-07-09", 10)], start, "2026-07-09");
      expect(text(root, ".settings-section__heading")).toBe("Token activity");
      expect(cells(root)).toHaveLength(364);
      expect(label(cells(root)[0])).toContain(fullDate("2025-07-11"));
      expect(at(cells(root)[0])).toEqual(["30", "88"]);
      expect(label(cells(root).at(-1))).toContain("10 tokens");
      expect(label(cells(root).at(-1))).toContain(fullDate("2026-07-09"));
      expect(at(cells(root).at(-1))).toEqual(["758", "74"]);
      const months = all<SVGTextElement>(root, ".usage-heatmap__month");
      expect(months.length).toBeGreaterThanOrEqual(12);
      expect(months[0]!.getAttribute("x")).toBe("30");
      expect(months[0]!.textContent.trim()).not.toBe("");
    },
  );

  it("puts days without usage and the quarters of the others into five levels", async () => {
    const { root } = await mount(
      [0, 10, 20, 30, 40].map((tokens, index) => usageDay(`2026-07-0${index + 5}`, tokens)),
      "2026-05-08",
      "2026-07-09",
    );
    expect(cells(root)).toHaveLength(63);
    for (const [index, cell] of cells(root).slice(-5).entries()) {
      expect(cell.classList.contains(`usage-heatmap__cell--l${index}`)).toBe(true);
      expect(label(cell)).toContain(`${index * 10} tokens`);
    }
  });

  it("keeps the cells of its days when values and range change", async () => {
    const { root, set } = await mount([usageDay("2026-07-09", 20)], "2026-05-08", "2026-07-09");
    const svg = root.querySelector(".usage-heatmap__svg");
    const initial = cells(root);
    const last = initial.at(-1)!;
    const x = Number(last.getAttribute("x"));
    expect(last.classList.contains("usage-heatmap__cell--l4")).toBe(true);

    const formats = countDateFormats();
    await set({ daily: [usageDay("2026-07-08", 10), usageDay("2026-07-09", 0)] });
    expect(formats()).toBe(0);
    expect(root.querySelector(".usage-heatmap__svg")).toBe(svg);
    expect(cells(root).every((cell, index) => cell === initial[index])).toBe(true);
    expect(last.classList.contains("usage-heatmap__cell--l0")).toBe(true);
    expect(last.classList.contains("usage-heatmap__cell--l4")).toBe(false);
    expect(label(last)).toContain("0 tokens");
    expect(last.getAttribute("aria-label")).toBe(label(last));

    await set({ startDate: "2026-05-15", endDate: "2026-07-16" });
    expect(root.querySelector(".usage-heatmap__svg")).toBe(svg);
    expect(cells(root)).toHaveLength(63);
    expect(cells(root).at(-8)).toBe(last);
    expect(cells(root)).not.toContain(initial[0]);
    expect(Number(last.getAttribute("x"))).toBe(x - 14);
    expect(label(cells(root).at(-1))).toContain(fullDate("2026-07-16"));

    await set({ startDate: "2026-05-16" });
    expect(root.querySelector(".usage-heatmap__svg")).toBeNull();
    await set({ startDate: "2026-05-15" });
    expect(cells(root)).toHaveLength(63);
    await set({ daily: [] });
    expect(root.querySelector(".usage-heatmap__svg")).toBeNull();
  });

  it("follows the language without replacing its cells", async () => {
    const { root, settle } = await mount(
      [usageDay("2026-07-09", 1234)],
      "2026-05-08",
      "2026-07-09",
    );
    const initial = cells(root);
    const last = initial.at(-1)!;
    const expectLocale = (locale: string) => {
      const format = (options: Intl.DateTimeFormatOptions, time: number) =>
        new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(time);
      expect(text(root, ".usage-heatmap__month")).toBe(
        format({ month: "short" }, Date.UTC(2026, 4, 8)),
      );
      expect(text(root, ".usage-heatmap__weekday")).toBe(
        format({ weekday: "short" }, Date.UTC(2023, 0, 2)),
      );
      expect(cells(root).every((cell, index) => cell === initial[index])).toBe(true);
      expect(root.querySelector("svg")!.getAttribute("aria-label")).toBe(
        i18n.t("usage.heatmap.title"),
      );
      expect(text(root, ".usage-heatmap__legend")).toContain(i18n.t("usage.heatmap.less"));
      const tokens = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(1234);
      expect(label(last)).toBe(
        `${fullDate("2026-07-09", locale)} · ${i18n.t("usage.heatmap.cellTokens", { tokens })}`,
      );
    };
    expectLocale("en");
    await useLocale("de");
    await settle();
    expectLocale("de");
  });
});
