import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import {
  addCostUsageTotals,
  createEmptyCostUsageTotals,
} from "@openclaw-src/infra/session-cost-usage-totals.ts";
import { measuredPromptTokens } from "@openclaw-src/shared/prompt-cache-hit-rate.ts";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { canonicalModelAuthProviderId } from "@ui/lib/model-auth.ts";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  formatAnalysisCost,
  formatDayLabel,
  formatTotalCost,
  formatUsageTokens,
  unpricedCostLabel,
  type UsageInsightStats,
} from "@ui/pages/usage/metrics.ts";
import type { UsageAggregates, UsageTotals } from "@ui/pages/usage/usage-state-types.ts";
import type { InsightItem } from "./insight-list";

export type InsightStat = {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly sub: string;
  readonly tone?: "good" | "warn" | "bad";
  readonly compact?: boolean;
};

export type InsightRanking = {
  readonly id: string;
  readonly heading: string;
  readonly items: readonly InsightItem[];
  readonly emptyText: string;
};

const lower = (key: string) => normalizeLowercaseStringOrEmpty(t(key));

export function insightStats(
  totals: UsageTotals,
  { messages, tools }: UsageAggregates,
  stats: UsageInsightStats,
): InsightStat[] {
  const none = t("usage.common.emptyValue");
  const prompt = measuredPromptTokens(totals);
  const cacheHitRate = prompt > 0 ? totals.cacheRead / prompt : 0;
  const errorPercent = stats.errorRate * 100;
  const { throughputTokensPerMin: tokensPerMin, throughputCostPerMin: costPerMin } = stats;
  const averageTokens = messages.total ? Math.round(totals.totalTokens / messages.total) : 0;
  const averageDuration =
    (stats.durationCount > 0 ? formatDurationCompact(stats.avgDurationMs) : undefined) ?? none;
  return [
    {
      id: "messages",
      label: t("usage.overview.messages"),
      value: formatNumber(messages.total),
      sub: `${formatNumber(messages.user)} ${lower("usage.overview.user")} · ${formatNumber(messages.assistant)} ${lower("usage.overview.assistant")}`,
    },
    {
      id: "throughput",
      label: t("usage.overview.throughput"),
      hint: t("usage.overview.throughputHint"),
      value:
        tokensPerMin === undefined
          ? none
          : `${formatUsageTokens(Math.round(tokensPerMin))} ${t("usage.overview.tokensPerMinute")}`,
      sub:
        costPerMin === undefined
          ? none
          : (unpricedCostLabel(costPerMin, totals.missingCostEntries) ??
            `${formatAnalysisCost(costPerMin)} ${t("usage.overview.perMinute")}${
              totals.missingCostEntries > 0 ? ` (${t("usage.partialShort")})` : ""
            }`),
      compact: true,
    },
    {
      id: "tool-calls",
      label: t("usage.overview.toolCalls"),
      value: formatNumber(tools.totalCalls),
      sub: `${tools.uniqueTools} ${t("usage.overview.toolsUsed")}`,
    },
    {
      id: "average-tokens",
      label: t("usage.overview.avgTokens"),
      value: formatUsageTokens(averageTokens),
      sub: t("usage.overview.acrossMessages", { count: formatNumber(messages.total) }),
    },
    {
      id: "cache-hit-rate",
      label: t("usage.overview.cacheHitRate"),
      hint: t("usage.overview.cacheHint"),
      value: prompt > 0 ? `${(cacheHitRate * 100).toFixed(1)}%` : none,
      sub: `${formatUsageTokens(totals.cacheRead)} ${t("usage.overview.cached")} · ${formatUsageTokens(prompt)} ${t("usage.overview.prompt")}`,
      tone:
        prompt > 0
          ? cacheHitRate > 0.6
            ? "good"
            : cacheHitRate > 0.3
              ? "warn"
              : "bad"
          : undefined,
    },
    {
      id: "error-rate",
      label: t("usage.overview.errorRate"),
      hint: t("usage.overview.errorHint"),
      value: `${errorPercent.toFixed(2)}%`,
      sub: `${messages.errors} ${lower("usage.overview.errors")} · ${averageDuration} ${t("usage.overview.avgSession")}`,
      tone: errorPercent > 5 ? "bad" : errorPercent > 1 ? "warn" : "good",
    },
  ];
}

const used = ({ totals }: { totals: UsageTotals }) =>
  totals.totalTokens > 0 || totals.totalCost > 0;

function costItem(
  label: string,
  { totals, count }: { totals: UsageTotals; count?: number },
  more: { source?: string; agentId?: string } = {},
): InsightItem {
  const parts = [
    more.source,
    formatUsageTokens(totals.totalTokens),
    count === undefined
      ? undefined
      : `${formatNumber(count)} ${t("usage.overview.messagesAbbrev")}`,
  ];
  return {
    label,
    agentId: more.agentId,
    value: formatTotalCost(totals),
    // Tokens order what has no price, always below what has one.
    weight: totals.totalCost || totals.totalTokens / 1e9,
    sub: parts.filter((part) => part !== undefined).join(" · "),
  };
}

/** One entry per provider, although the report may name it by several ids. */
function providerTotals(entries: UsageAggregates["byProvider"]) {
  const groups = Map.groupBy(
    entries,
    ({ provider }) => canonicalModelAuthProviderId(provider ?? "") || provider || "",
  );
  return [...groups]
    .map(([id, group]) => {
      const totals = createEmptyCostUsageTotals();
      for (const entry of group) {
        addCostUsageTotals(totals, entry.totals);
      }
      return { id, totals, count: group.reduce((sum, entry) => sum + entry.count, 0) };
    })
    .toSorted(
      (a, b) =>
        b.totals.totalCost - a.totals.totalCost || b.totals.totalTokens - a.totals.totalTokens,
    );
}

export function insightRankings(
  aggregates: UsageAggregates,
  providerLabel: (id: string) => string,
): InsightRanking[] {
  const unknown = t("usage.common.unknown");
  const ranking = (
    id: string,
    headingKey: string,
    emptyKey: string,
    items: readonly InsightItem[],
  ): InsightRanking => ({ id, heading: t(headingKey), emptyText: t(emptyKey), items });
  return [
    ranking(
      "models",
      "usage.overview.topModels",
      "usage.overview.noModelData",
      aggregates.byModel
        .filter(used)
        .slice(0, 5)
        .map((entry) =>
          costItem(entry.model ?? unknown, entry, {
            source: entry.provider ? providerLabel(entry.provider) : undefined,
          }),
        ),
    ),
    ranking(
      "providers",
      "usage.overview.topProviders",
      "usage.overview.noProviderData",
      providerTotals(aggregates.byProvider)
        .filter(used)
        .slice(0, 5)
        .map((entry) => costItem(entry.id ? providerLabel(entry.id) : unknown, entry)),
    ),
    ranking(
      "tools",
      "usage.overview.topTools",
      "usage.overview.noToolCalls",
      aggregates.tools.tools.slice(0, 6).map(({ name, count }) => ({
        label: name,
        value: `${formatNumber(count)} ${t("usage.overview.calls")}`,
        weight: count,
      })),
    ),
    ranking(
      "agents",
      "usage.overview.topAgents",
      "usage.overview.noAgentData",
      aggregates.byAgent
        .filter(used)
        .slice(0, 5)
        .map((entry) => costItem(entry.agentId, entry, { agentId: entry.agentId })),
    ),
    ranking(
      "channels",
      "usage.overview.topChannels",
      "usage.overview.noChannelData",
      aggregates.byChannel
        .filter(used)
        .slice(0, 5)
        .map((entry) => costItem(entry.channel, entry)),
    ),
  ];
}

/** The days on which the largest share of the messages failed. */
export function peakErrorDays(daily: UsageAggregates["daily"]): InsightItem[] {
  return daily
    .filter((day) => day.messages > 0 && day.errors > 0)
    .map((day) => ({ ...day, rate: day.errors / day.messages }))
    .toSorted((a, b) => b.rate - a.rate)
    .slice(0, 5)
    .map((day) => ({
      label: formatDayLabel(day.date),
      value: `${(day.rate * 100).toFixed(2)}%`,
      weight: day.rate,
      sub: `${formatNumber(day.errors)} ${lower("usage.overview.errors")} · ${formatNumber(day.messages)} ${t("usage.overview.messagesAbbrev")} · ${formatUsageTokens(day.tokens)}`,
    }));
}
