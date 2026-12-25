import { parseDateStringTimestampMs } from "@openclaw/normalization-core/number-coercion";
import { i18n } from "@ui/i18n/index.ts";
import { registerMemoryWikiPanelEnglish } from "@ui/i18n/locales/en-memory-wiki-panel.ts";
import { pathDisplayName } from "@ui/lib/path-display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { WikiImportInsights, WikiOverview } from "@ui/pages/agents/memory/wiki-resources.ts";
import type { SettingsStatusKind } from "../../../shared/settings-kit/settings-status";

registerEnglishCatalog(registerMemoryWikiPanelEnglish);

type ImportItem = WikiImportInsights["clusters"][number]["items"][number];
type OverviewItem = WikiOverview["clusters"][number]["items"][number];

/** One imported chat, or one page of the wiki. */
export type WikiCard =
  | { readonly kind: "insights"; readonly item: ImportItem }
  | { readonly kind: "wiki"; readonly item: OverviewItem };

export type WikiCluster = {
  readonly key: string;
  readonly heading: string;
  readonly note?: string;
  readonly cards: readonly WikiCard[];
};

/** What an opened resource of the wiki shows. */
export type WikiResult = {
  /** Counts of the whole wiki. */
  readonly totals?: string;
  /** Says that there is more than what is listed. */
  readonly bounded?: string;
  readonly clusters: readonly WikiCluster[];
  /** Shown while there is no cluster. */
  readonly empty: { readonly message: string; readonly hint?: string };
};

export type WikiCardDetail = {
  readonly metadata: string;
  readonly lists: readonly { readonly label: string; readonly entries: readonly string[] }[];
  readonly preferences: string;
  readonly heading: string;
  readonly facts: readonly { readonly label: string; readonly value: string }[];
  readonly openLabel: string;
};

function count(
  kind: "page" | "claimRow" | "openQuestion" | "contradiction" | "chat" | "signal",
  value: number,
): string {
  return t(`memoryWikiPanel.wiki.counts.${kind}${value === 1 ? "One" : "s"}`, {
    count: String(value),
  });
}

const join = (parts: readonly (string | false | undefined)[]) => parts.filter(Boolean).join(" · ");

export function formatCompactDateTime(value: string): string {
  const parsed = parseDateStringTimestampMs(value);
  return parsed === undefined
    ? value
    : new Date(parsed).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

function bounded(data: WikiImportInsights | WikiOverview | null): string | undefined {
  if (!data?.truncated) {
    return undefined;
  }
  const returned = data.clusters.reduce((total, { itemCount }) => total + itemCount, 0);
  return t("memoryWikiPanel.wiki.boundedResults", {
    returned: returned.toLocaleString(i18n.getLocale()),
    total: data.totalItems.toLocaleString(i18n.getLocale()),
  });
}

export function describeInsights(data: WikiImportInsights | null): WikiResult {
  return {
    bounded: bounded(data),
    clusters: (data?.clusters ?? []).map((cluster) => ({
      key: cluster.key,
      heading: join([
        cluster.label,
        count("chat", cluster.itemCount),
        cluster.highRiskCount > 0 &&
          t("memoryWikiPanel.wiki.counts.sensitive", { count: String(cluster.highRiskCount) }),
        cluster.preferenceSignalCount > 0 && count("signal", cluster.preferenceSignalCount),
      ]),
      ...(cluster.withheldCount > 0
        ? {
            note: t(
              cluster.withheldCount === 1
                ? "memoryWikiPanel.wiki.withheldDigestOne"
                : "memoryWikiPanel.wiki.withheldDigests",
              { count: String(cluster.withheldCount) },
            ),
          }
        : {}),
      cards: cluster.items.map((item) => ({ kind: "insights", item })),
    })),
    empty: {
      message: t("memoryWikiPanel.wiki.noInsights"),
      hint: t("memoryWikiPanel.wiki.noInsightsHint"),
    },
  };
}

function questions(cluster: WikiOverview["clusters"][number]): string {
  const pages = cluster.items.filter((item) => item.questionCount > 0).length;
  const questionCount = count("openQuestion", cluster.questionCount);
  return pages > 0
    ? t("memoryWikiPanel.wiki.questionCountOnPages", {
        questionCount,
        pageCount: count("page", pages),
      })
    : questionCount;
}

export function describeOverview(data: WikiOverview | null): WikiResult {
  const totals = join([
    count("page", data?.totalPages ?? 0),
    data !== null && data.totalClaims > 0 && count("claimRow", data.totalClaims),
    data !== null && data.totalQuestions > 0 && count("openQuestion", data.totalQuestions),
    data !== null &&
      data.totalContradictions > 0 &&
      count("contradiction", data.totalContradictions),
  ]);
  return {
    totals,
    bounded: bounded(data),
    clusters: (data?.clusters ?? []).map((cluster) => ({
      key: cluster.key,
      heading: join([
        t("memoryWikiPanel.wiki.sectionPageSummary", {
          label: cluster.label,
          count: count("page", cluster.itemCount),
        }),
        cluster.claimCount > 0 && count("claimRow", cluster.claimCount),
        cluster.questionCount > 0 && questions(cluster),
        cluster.contradictionCount > 0 && count("contradiction", cluster.contradictionCount),
      ]),
      cards: cluster.items.map((item) => ({ kind: "wiki", item })),
    })),
    empty: data?.totalPages
      ? { message: t("memoryWikiPanel.wiki.noCards"), hint: totals }
      : { message: t("memoryWikiPanel.wiki.emptyWiki") },
  };
}

export const cardGist = ({ kind, item }: WikiCard): string | undefined =>
  kind === "insights" ? item.summary : item.snippet;

/** A report has nothing to unfold, so its row opens the page. */
export const opensDirectly = ({ kind, item }: WikiCard): boolean =>
  kind === "wiki" && item.kind === "report";

export function cardStatus({
  kind,
  item,
}: WikiCard): { readonly kind: SettingsStatusKind; readonly label: string } | null {
  if (kind !== "insights") {
    return null;
  }
  if (item.digestStatus === "withheld") {
    return { kind: "warn", label: t("memoryWikiPanel.wiki.risk.needsReview") };
  }
  return {
    kind: item.riskLevel === "high" ? "danger" : "muted",
    label: t(`memoryWikiPanel.wiki.risk.${item.riskLevel}`),
  };
}

function importFacts(item: ImportItem): (readonly [string, string | undefined])[] {
  return [
    ["startedWith", item.firstUserLine],
    ["endedOn", item.lastUserLine === item.firstUserLine ? undefined : item.lastUserLine],
    [
      "messages",
      join([
        t("memoryWikiPanel.wiki.counts.userMessages", { count: String(item.userMessageCount) }),
        t("memoryWikiPanel.wiki.counts.assistantMessages", {
          count: String(item.assistantMessageCount),
        }),
      ]),
    ],
    ["riskReasons", item.riskReasons.join(", ")],
    ["labels", item.labels.join(", ")],
  ];
}

export function describeCard({ kind, item }: WikiCard): WikiCardDetail {
  const { pagePath, updatedAt } = item;
  const lists: (readonly [string, readonly string[]])[] =
    kind === "insights"
      ? [
          ["candidateSignals", item.candidateSignals],
          ["corrections", item.correctionSignals],
        ]
      : [
          ["claims", item.claims],
          ["openQuestions", item.questions],
          ["contradictions", item.contradictions],
        ];
  const facts =
    kind === "insights"
      ? importFacts(item)
      : ([
          ["wikiPage", pagePath],
          ["id", item.id],
        ] as const);
  const text = (key: string) => t(`memoryWikiPanel.wiki.${key}`);
  return {
    metadata: join([
      updatedAt ? formatCompactDateTime(updatedAt) : pathDisplayName(pagePath),
      kind === "insights" &&
        item.activeBranchMessages > 0 &&
        t("memoryWikiPanel.wiki.counts.messages", { count: String(item.activeBranchMessages) }),
    ]),
    lists: lists.flatMap(([key, entries]) =>
      entries.length > 0 ? [{ label: text(key), entries }] : [],
    ),
    preferences: kind === "insights" ? item.preferenceSignals.join(" · ") : "",
    heading: text(kind === "insights" ? "importDetails" : "pageDetails"),
    facts: facts.flatMap(([key, value]) => (value ? [{ label: text(key), value }] : [])),
    openLabel: text(kind === "insights" ? "openSourcePage" : "openWikiPage"),
  };
}
