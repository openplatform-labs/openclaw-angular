import type { SessionSystemPromptReport } from "../../generated/repo/src/config/sessions/session-system-prompt-report.d.ts";
import type {
  CostUsageTotals,
  SessionLogEntry,
  UsageDailyBucket,
} from "../../generated/repo/src/infra/session-cost-usage.types.d.ts";
import type { SessionUsageTimeSeries } from "../../generated/repo/src/shared/session-usage-timeseries-types.d.ts";
import type {
  SessionUsageEntry,
  UsageOverviewOptions,
} from "../../generated/repo/src/shared/usage-types.d.ts";
import { bundleSource } from "../source-bundle.ts";
import {
  type Answers,
  DAY,
  HOUR,
  MINUTE,
  optionalText,
  type Params,
  SECOND,
  strings,
  text,
  type World,
} from "./kit.ts";

type OverviewModule = typeof import("../../generated/repo/src/shared/usage-overview.d.ts");
type Usage = NonNullable<SessionUsageEntry["usage"]>;

/** Dollars for a million tokens. */
type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };
const MODELS: Record<string, { provider: string; price: Price }> = {
  "gpt-5-mini": {
    provider: "openai",
    price: { input: 0.25, output: 2, cacheRead: 0.025, cacheWrite: 0 },
  },
  "claude-sonnet-4-6": {
    provider: "anthropic",
    price: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
  },
  "claude-opus-4-8": {
    provider: "anthropic",
    price: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  },
};
const TOOLS = ["exec", "read", "browser", "web_search", "message", "sessions_list"];

type Row = {
  key: string;
  label: string;
  model: keyof typeof MODELS;
  channel?: string;
  /** The days before now on which the session was used. */
  days: readonly number[];
  /** Thousands of new input tokens on a day. */
  input: number;
  hour: number;
};
const range = (first: number, last: number): number[] =>
  Array.from({ length: last - first + 1 }, (_, index) => first + index);

const ROWS: readonly Row[] = [
  { key: "agent:main:main", label: "Molty", model: "claude-sonnet-4-6", days: range(0, 29), input: 42, hour: 9 },
  { key: "agent:forge:sample-1", label: "Sample dashboard", model: "gpt-5-mini", days: range(0, 5), input: 120, hour: 14 },
  { key: "agent:forge:sample-2", label: "Build notes", model: "gpt-5-mini", days: [0, 1, 7, 8], input: 60, hour: 16 },
  { key: "agent:scout:sample-1", label: "Research outline", model: "claude-opus-4-8", days: [0, 2, 3, 9, 10], input: 85, hour: 20 },
  { key: "agent:main:tax-research", label: "Tax filing research", model: "claude-opus-4-8", days: [4, 5, 6, 12], input: 140, hour: 19 },
  { key: "agent:main:whatsapp:group:family", label: "Family", model: "gpt-5-mini", channel: "whatsapp", days: range(0, 20), input: 12, hour: 18 },
  { key: "agent:main:discord:channel:openclaw-dev", label: "#openclaw-dev", model: "claude-sonnet-4-6", channel: "discord", days: range(1, 26), input: 25, hour: 11 },
  { key: "agent:main:lisbon-trip", label: "Lisbon trip planning", model: "gpt-5-mini", days: [13, 14, 15], input: 30, hour: 21 },
  { key: "agent:main:release-notes", label: "Release notes review", model: "claude-sonnet-4-6", days: [2, 16, 17], input: 70, hour: 10 },
];

const emptyTotals = (): CostUsageTotals => ({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  totalCost: 0,
  inputCost: 0,
  outputCost: 0,
  cacheReadCost: 0,
  cacheWriteCost: 0,
  missingCostEntries: 0,
  cacheUnmeasuredInput: 0,
});

function priced(input: number, { price }: { price: Price }): CostUsageTotals {
  const totals = emptyTotals();
  totals.input = input;
  totals.output = Math.round(input * 0.35);
  totals.cacheRead = input * 6;
  totals.cacheWrite = price.cacheWrite > 0 ? Math.round(input * 0.8) : 0;
  totals.totalTokens = totals.input + totals.output + totals.cacheRead + totals.cacheWrite;
  totals.inputCost = (totals.input * price.input) / 1e6;
  totals.outputCost = (totals.output * price.output) / 1e6;
  totals.cacheReadCost = (totals.cacheRead * price.cacheRead) / 1e6;
  totals.cacheWriteCost = (totals.cacheWrite * price.cacheWrite) / 1e6;
  totals.totalCost =
    totals.inputCost + totals.outputCost + totals.cacheReadCost + totals.cacheWriteCost;
  return totals;
}

function add(target: CostUsageTotals, { missingCostByModel: _, ...source }: CostUsageTotals): void {
  for (const [name, value] of Object.entries(source)) {
    // SAFETY: the source has only the numbers of CostUsageTotals.
    target[name as keyof typeof source] += value;
  }
}

function usageOf(row: Row, now: number): Usage {
  const model = MODELS[row.model];
  if (!model) throw new Error(`no price for ${row.model}`);
  const total = emptyTotals();
  const daily: NonNullable<Usage["dailyBreakdown"]> = [];
  const messages: NonNullable<Usage["dailyMessageCounts"]> = [];
  const quarters: NonNullable<Usage["utcQuarterHourTokenUsage"]> = [];
  const quarterMessages: NonNullable<Usage["utcQuarterHourMessageCounts"]> = [];
  const modelDaily: NonNullable<Usage["dailyModelUsage"]> = [];
  const latencies: NonNullable<Usage["dailyLatency"]> = [];
  const times: number[] = [];
  for (const age of row.days.toReversed()) {
    const start = new Date(now - age * DAY);
    if (age > 0) start.setHours(row.hour, 0, 0, 0);
    const at = Math.min(start.getTime(), now);
    times.push(at);
    const date = new Date(at).toISOString().slice(0, 10);
    // Some days are busier than others, and always the same ones.
    const day = priced(row.input * 1000 * (1 + ((age * 7 + row.hour) % 5) / 4), model);
    add(total, day);
    daily.push({ ...day, date, tokens: day.totalTokens, cost: day.totalCost });
    const user = 4 + (age % 4);
    const toolCalls = user * 3;
    const counts = {
      total: user * 2,
      user,
      assistant: user,
      toolCalls,
      toolResults: toolCalls,
      errors: age % 6 === 4 ? 2 : 0,
    };
    messages.push({ ...counts, date });
    const quarterIndex = Math.floor((at % DAY) / (15 * MINUTE));
    quarterMessages.push({ ...counts, date, quarterIndex });
    const { input, output, cacheRead, cacheWrite, totalTokens, totalCost } = day;
    quarters.push({ date, quarterIndex, input, output, cacheRead, cacheWrite, totalTokens, totalCost });
    modelDaily.push({
      date,
      provider: model.provider,
      model: row.model,
      tokens: totalTokens,
      cost: totalCost,
      count: user,
    });
    latencies.push({
      date,
      count: user,
      avgMs: 9 * SECOND,
      p95Ms: 21 * SECOND,
      minMs: 2 * SECOND,
      maxMs: 24 * SECOND,
      timedMs: user * 9 * SECOND,
      timedTokens: output,
      timedCost: totalCost,
    });
  }
  const count = (name: "total" | "user" | "assistant" | "toolCalls" | "toolResults" | "errors") =>
    messages.reduce((sum, entry) => sum + entry[name], 0);
  const user = count("user");
  const calls = count("toolCalls");
  const tools = TOOLS.map((name, index) => ({ name, count: Math.floor(calls / 2 ** (index + 1)) }));
  return {
    ...total,
    sessionId: `session:${row.key}`,
    firstActivity: times[0],
    lastActivity: times.at(-1),
    durationMs: 38 * MINUTE + row.days.length * 4 * MINUTE,
    activityDates: daily.map(({ date }) => date),
    dailyBreakdown: daily,
    dailyMessageCounts: messages,
    utcQuarterHourMessageCounts: quarterMessages,
    utcQuarterHourTokenUsage: quarters,
    dailyLatency: latencies,
    dailyModelUsage: modelDaily,
    messageCounts: {
      total: count("total"),
      user,
      assistant: count("assistant"),
      toolCalls: calls,
      toolResults: count("toolResults"),
      errors: count("errors"),
    },
    toolUsage: {
      totalCalls: tools.reduce((sum, tool) => sum + tool.count, 0),
      uniqueTools: tools.length,
      tools,
    },
    modelUsage: [{ provider: model.provider, model: row.model, count: user, totals: { ...total } }],
    latency: {
      count: user,
      avgMs: 9 * SECOND,
      p95Ms: 21 * SECOND,
      minMs: 2 * SECOND,
      maxMs: 24 * SECOND,
      timedMs: user * 9 * SECOND,
      timedTokens: total.output,
      timedCost: total.totalCost,
    },
  };
}

function contextReport(entry: SessionUsageEntry): SessionSystemPromptReport {
  const file = (name: string, rawChars: number) => ({
    name,
    path: `/Users/demo/Projects/openclaw/${name}`,
    origin: { kind: "agent-workspace" as const },
    missing: false,
    rawChars,
    injectedChars: Math.min(rawChars, 20_000),
    truncated: rawChars > 20_000,
  });
  const files = [
    file("AGENTS.md", 24_310),
    file("SOUL.md", 1_820),
    file("USER.md", 940),
    file("TOOLS.md", 2_260),
    file("MEMORY.md", 8_140),
  ];
  const skills = [
    { name: "release-notes", blockChars: 1_240 },
    { name: "support-triage", blockChars: 980 },
  ];
  const tools = TOOLS.map((name, index) => ({
    name,
    source: "openclaw" as const,
    summaryChars: 180 + index * 20,
    schemaChars: 2_400 - index * 260,
    propertiesCount: 9 - index,
  }));
  const projectContextChars = files.reduce((sum, { injectedChars }) => sum + injectedChars, 0);
  return {
    source: "run",
    generatedAt: entry.updatedAt ?? 0,
    sessionId: entry.sessionId,
    sessionKey: entry.key,
    provider: entry.modelProvider,
    model: entry.model,
    workspaceDir: "/Users/demo/Projects/openclaw",
    sandbox: { mode: "off", sandboxed: false },
    systemPrompt: {
      chars: projectContextChars + 14_600,
      projectContextChars,
      nonProjectContextChars: 14_600,
    },
    injectedWorkspaceFiles: files,
    skills: {
      promptChars: skills.reduce((sum, { blockChars }) => sum + blockChars, 0),
      entries: skills,
    },
    tools: {
      listChars: tools.reduce((sum, { summaryChars }) => sum + summaryChars, 0),
      schemaChars: tools.reduce((sum, { schemaChars }) => sum + schemaChars, 0),
      entries: tools,
    },
  };
}

function options(params: Params): UsageOverviewOptions {
  const { limit, offset, sort, sortDirection } = params;
  return {
    ...(typeof limit === "number" ? { limit } : {}),
    ...(typeof offset === "number" ? { offset } : {}),
    query: optionalText(params, "query"),
    selectedDays: strings(params.selectedDays),
    selectedSessions: strings(params.selectedSessions),
    selectedHours: Array.isArray(params.selectedHours)
      ? params.selectedHours.filter((hour) => typeof hour === "number")
      : [],
    ...(sort === "recent" ||
    sort === "tokens" ||
    sort === "cost" ||
    sort === "messages" ||
    sort === "errors"
      ? { sort }
      : {}),
    ...(sortDirection === "asc" || sortDirection === "desc" ? { sortDirection } : {}),
  };
}

const RANGES: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90, "1y": 365, all: 365 };

/** The Usage page. The totals follow from the sessions, as in the Gateway. */
export function usageAnswers({ now, prepared }: World): Answers {
  const entries = ROWS.map((row): SessionUsageEntry => {
    const usage = usageOf(row, now);
    return {
      key: row.key,
      label: row.label,
      sessionId: usage.sessionId,
      agentId: row.key.split(":")[1],
      channel: row.channel,
      chatType: row.channel ? "group" : "direct",
      model: row.model,
      modelProvider: MODELS[row.model]?.provider,
      updatedAt: usage.lastActivity,
      usage,
      hasContextWeight: true,
    };
  });
  let overview: Promise<OverviewModule> | undefined;
  const loadOverview = () =>
    (overview ??= bundleSource("src/shared/usage-overview.ts", "usage-overview.mjs").then(
      (url) => import(url),
    ));

  /** The part of a session that lies in a period. */
  const within = (entry: SessionUsageEntry, from: string, to: string): SessionUsageEntry[] => {
    const row = ROWS.find(({ key }) => key === entry.key);
    const days = row?.days.filter((age) => {
      const date = new Date(now - age * DAY).toISOString().slice(0, 10);
      return date >= from && date <= to;
    });
    if (!row || !days?.length) return [];
    const usage = usageOf({ ...row, days }, now);
    return [{ ...entry, usage, updatedAt: usage.lastActivity }];
  };
  const period = (params: Params) => {
    const today = new Date(now).toISOString().slice(0, 10);
    const days = RANGES[optionalText(params, "range") ?? "30d"] ?? 30;
    const endDate = optionalText(params, "endDate") ?? today;
    return {
      startDate:
        optionalText(params, "startDate") ??
        new Date(now - (days - 1) * DAY).toISOString().slice(0, 10),
      endDate,
    };
  };
  const detail = (params: Params, key: string): SessionUsageEntry => {
    const [first] = entries;
    if (!first) throw new Error("no sessions");
    const entry: SessionUsageEntry = entries.find((known) => known.key === key) ?? {
      ...first,
      key,
      label: undefined,
      agentId: key.split(":")[1] ?? "main",
      sessionId: `session:${key}`,
    };
    return params.includeContextWeight === true
      ? { ...entry, contextWeight: contextReport(entry) }
      : entry;
  };

  return {
    "sessions.usage": async (params) => {
      const key = optionalText(params, "key");
      // The profile of a person reads a whole year of activity. The original mock has one.
      if (params.projection === "activity") return prepared["sessions.usage"];
      const { buildUsageOverview } = await loadOverview();
      const { startDate, endDate } = period(params);
      const agentId = optionalText(params, "agentId");
      const timeZone = optionalText(params, "timeZone");
      const dayBucket: UsageDailyBucket = timeZone
        ? { mode: "time-zone", timeZone }
        : { mode: "utc-offset", utcOffsetMinutes: 0 };
      const rows = key
        ? [detail(params, key)]
        : entries
            .filter((entry) => !agentId || entry.agentId === agentId)
            .flatMap((entry) => within(entry, startDate, endDate));
      return {
        updatedAt: Date.now(),
        startDate,
        endDate,
        ...buildUsageOverview({ rows, options: options(params), dayBucket, compact: params.projection === "overview" }),
      };
    },
    "sessions.usage.timeseries": (params) => {
      const entry = detail(params, text(params, "key"));
      const model = MODELS[entry.model ?? ""];
      const chosen = strings(params.selectedDays);
      const points: SessionUsageTimeSeries["points"] = [];
      let cumulativeTokens = 0;
      let cumulativeCost = 0;
      for (const { date, quarterIndex, input } of entry.usage?.utcQuarterHourTokenUsage ?? []) {
        if (!model || (chosen.length > 0 && !chosen.includes(date))) continue;
        const start = Date.parse(date) + quarterIndex * 15 * MINUTE;
        for (const [index, share] of [0.2, 0.45, 0.35].entries()) {
          const part = priced(Math.round(input * share), model);
          cumulativeTokens += part.totalTokens;
          cumulativeCost += part.totalCost;
          points.push({
            timestamp: start + index * 6 * MINUTE,
            input: part.input,
            output: part.output,
            cacheRead: part.cacheRead,
            cacheWrite: part.cacheWrite,
            totalTokens: part.totalTokens,
            cost: part.totalCost,
            cumulativeTokens,
            cumulativeCost,
          });
        }
      }
      return { sessionId: entry.sessionId, points } satisfies SessionUsageTimeSeries;
    },
    "sessions.usage.logs": (params) => {
      const entry = detail(params, text(params, "key"));
      const last = entry.usage?.lastActivity ?? now;
      const log = (
        age: number,
        role: SessionLogEntry["role"],
        content: string,
        tokens?: number,
      ): SessionLogEntry => ({
        timestamp: last - age,
        role,
        content,
        ...(tokens ? { tokens, cost: tokens * 2.4e-6 } : {}),
      });
      return {
        logs: [
          log(50 * MINUTE, "user", "What changed on the release branch since yesterday?"),
          log(49 * MINUTE, "tool", "[Tool: exec] git log --oneline --since=yesterday", 640),
          log(49 * MINUTE - 4 * SECOND, "toolResult", "[Tool Result]\n8f3c1d2 Fix the sidebar order\n1b7e90a Update the notes"),
          log(48 * MINUTE, "assistant", "Two commits: the order of the sidebar, and the release notes.", 18_400),
          log(HOUR / 3, "user", "Add both to the notes, breaking changes first."),
          log(19 * MINUTE, "tool", "[Tool: read] CHANGELOG.md\n[Tool: exec] pnpm changelog:check", 910),
          log(18 * MINUTE, "toolResult", "[Tool Result] Error: the section \"Unreleased\" is missing"),
          log(16 * MINUTE, "assistant", "The notes are updated. I added the missing section \"Unreleased\" first.", 22_750),
        ],
      } satisfies { logs: SessionLogEntry[] };
    },
  };
}
