import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { formatDateTimeRangeMs, formatMs, formatNumber } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ParsedSessionLog } from "@ui/pages/usage/helpers.ts";
import { formatPartialCost, formatUsageTokens } from "@ui/pages/usage/metrics.ts";
import type { UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";
import type { InsightItem } from "../charts/insight-list";

type SessionUsage = NonNullable<UsageSessionEntry["usage"]>;

/**
 * The messages of the selected part of the time: undefined without a selection, null while they are
 * not loaded. Totals of the whole session never stand in for them.
 */
export type IntervalLogs = readonly ParsedSessionLog[] | null | undefined;

export type SummaryCard = {
  readonly labelKey: string;
  readonly value: string;
  readonly meta: string;
  readonly note?: string;
};

const TOP = 6;

export function sessionBadges(session: UsageSessionEntry): string[] {
  const provider = session.modelProvider || session.providerOverride;
  return [
    session.channel && `channel:${session.channel}`,
    session.agentId && `agent:${session.agentId}`,
    provider && `provider:${provider}`,
    session.model && `model:${session.model}`,
  ].filter((badge): badge is string => Boolean(badge));
}

function activitySpan({ firstActivity: first, lastActivity: last }: SessionUsage): string {
  if (first && last) {
    return formatDateTimeRangeMs(first, last);
  }
  const only = first || last;
  return only ? formatMs(only) : t("usage.common.emptyValue");
}

function countMessages(logs: readonly ParsedSessionLog[]) {
  const user = logs.filter(({ log }) => log.role === "user").length;
  const assistant = logs.filter(({ log }) => log.role === "assistant").length;
  return { total: user + assistant, user, assistant };
}

/** Only calls: a result repeats the name of the tool that it answers. */
function countCalls(logs: readonly ParsedSessionLog[]): Map<string, number> {
  const calls = new Map<string, number>();
  for (const { log, toolInfo } of logs) {
    if (log.role === "assistant") {
      for (const [name, count] of toolInfo.tools) {
        calls.set(name, (calls.get(name) ?? 0) + count);
      }
    }
  }
  return calls;
}

export function sessionSummary(usage: SessionUsage, intervalLogs: IntervalLogs) {
  const none = t("usage.common.emptyValue");
  const interval = intervalLogs !== undefined;
  const dated = intervalLogs?.filter(({ log }) => log.timestamp > 0) ?? [];
  const messages = interval
    ? dated.length > 0
      ? countMessages(dated)
      : undefined
    : (usage.messageCounts ?? { total: 0, user: 0, assistant: 0 });
  const calls = dated.length > 0 ? countCalls(dated) : undefined;
  const tools = usage.toolUsage;
  const totalCalls = calls
    ? [...calls.values()].reduce((sum, count) => sum + count, 0)
    : (tools?.totalCalls ?? 0);
  const uniqueTools = calls ? calls.size : (tools?.uniqueTools ?? 0);
  const unknownCalls = interval && !calls;

  const cards: SummaryCard[] = [
    {
      labelKey: "usage.overview.messages",
      value: messages ? formatNumber(messages.total) : none,
      meta: messages
        ? t("usage.overview.messageCounts", {
            user: formatNumber(messages.user),
            assistant: formatNumber(messages.assistant),
          })
        : none,
      note: interval ? t("usage.details.loadedIntervalMessages") : undefined,
    },
    {
      labelKey: "usage.overview.toolCalls",
      value: unknownCalls ? none : formatNumber(totalCalls),
      meta: t("usage.overview.uniqueToolsCount", {
        count: unknownCalls ? none : String(uniqueTools),
      }),
    },
    {
      labelKey: "usage.overview.errors",
      value: interval ? none : formatNumber(usage.messageCounts?.errors ?? 0),
      meta: `${interval ? none : formatNumber(usage.messageCounts?.toolResults ?? 0)} ${t("usage.overview.toolResults")}`,
    },
    {
      labelKey: "usage.details.duration",
      value: formatDurationCompact(usage.durationMs) ?? none,
      meta: activitySpan(usage),
    },
  ];
  const toolItems = (tools?.tools ?? []).slice(0, TOP).map((tool): InsightItem => {
    const count = calls ? (calls.get(tool.name) ?? 0) : tool.count;
    return {
      label: tool.name,
      value: unknownCalls ? none : formatNumber(count),
      weight: unknownCalls ? 0 : count,
    };
  });
  const modelItems = (usage.modelUsage ?? []).slice(0, TOP).map(({ model, totals }) => ({
    label: model ?? t("usage.common.unknown"),
    value: formatPartialCost(totals.totalCost, totals.missingCostEntries > 0),
    weight: totals.totalCost || totals.totalTokens / 1e9,
    sub: formatUsageTokens(totals.totalTokens),
  }));
  return { cards, toolItems, modelItems };
}
