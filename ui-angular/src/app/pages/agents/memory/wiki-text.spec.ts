import { i18n } from "@ui/i18n/index.ts";
import type { WikiImportInsights, WikiOverview } from "@ui/pages/agents/memory/wiki-resources.ts";
import { beforeEach, describe, expect, it } from "vitest";
import { IMPORTED_CHAT, INSIGHTS, OVERVIEW, WIKI_PAGE } from "./testing/wiki";
import { cardStatus, describeCard, describeInsights, describeOverview } from "./wiki-text";

beforeEach(() => i18n.setLocale("en"));

describe("imported chats", () => {
  it("are summed up by topic, with what needs a look", () => {
    const { clusters, bounded } = describeInsights(INSIGHTS);
    expect(clusters.map(({ heading, note }) => [heading, note])).toEqual([
      ["Travel · 1 conversation · 1 signal", undefined],
      ["Health · 1 conversation · 1 sensitive", "1 digest was withheld pending review."],
    ]);
    expect(clusters.map(({ cards }) => cardStatus(cards[0]!)?.label)).toEqual([
      "low risk",
      "needs review",
    ]);
    expect(bounded).toBeUndefined();
  });

  it("list only the facts that are known", () => {
    const detail = describeCard({
      kind: "insights",
      item: { ...IMPORTED_CHAT, lastUserLine: IMPORTED_CHAT.firstUserLine },
    });
    expect(detail.lists).toEqual([
      { label: "Potentially useful signals", entries: ["prefers direct airline receipts"] },
    ]);
    expect(detail.facts.map(({ label }) => label)).toHaveLength(3);
    expect(detail.facts[0]?.value).toBe("how do i get receipts?");
  });
});

describe("the pages of the wiki", () => {
  it("are summed up for the whole wiki and by section", () => {
    const { clusters, totals } = describeOverview(OVERVIEW);
    expect(totals).toBe("2 pages · 2 claim rows · 1 open question · 1 contradiction");
    expect(clusters[0]?.heading).toBe(
      "Syntheses: 1 page · 2 claim rows · 1 open question on 1 page · 1 contradiction",
    );
    expect(describeCard({ kind: "wiki", item: WIKI_PAGE }).lists.map(({ label }) => label)).toEqual(
      ["Claims", expect.any(String), expect.any(String)],
    );
  });

  it("tell a wiki without cards from an empty one", () => {
    const pages: WikiOverview = { ...OVERVIEW, clusters: [], totalPages: 318, totalClaims: 0 };
    expect(describeOverview(pages).empty).toMatchObject({
      message: expect.stringContaining("No overview cards yet"),
      hint: expect.stringContaining("318 pages"),
    });
    expect(describeOverview({ ...pages, totalPages: 0 }).empty.message).toContain(
      "No compiled wiki pages yet",
    );
    expect(describeOverview(null).empty.message).toContain("No compiled wiki pages yet");
  });
});

it("says how many items were left out", () => {
  const sizes = [2_499, 1];
  const expected = "Showing the newest 2,500 of 2,501 items.";
  const insights: WikiImportInsights = {
    ...INSIGHTS,
    totalItems: 2_501,
    truncated: true,
    clusters: INSIGHTS.clusters.map((cluster, index) => ({
      ...cluster,
      itemCount: sizes[index]!,
    })),
  };
  expect(describeInsights(insights).bounded).toBe(expected);
  const overview: WikiOverview = {
    ...OVERVIEW,
    totalItems: 2_501,
    truncated: true,
    clusters: sizes.map((itemCount) => ({ ...OVERVIEW.clusters[0]!, itemCount })),
  };
  expect(describeOverview(overview).bounded).toBe(expected);
});
