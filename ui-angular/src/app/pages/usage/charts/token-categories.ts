/**
 * The parts of a token total, in the order in which every chart of the page draws them. The colours
 * are those of the chart series: Carbon has the same blue for the original's accent and info.
 */
export const TOKEN_CATEGORIES = [
  {
    key: "output",
    costKey: "outputCost",
    className: "usage-token-output",
    labelKey: "usage.breakdown.output",
    hintKey: "usage.details.assistantOutputTokens",
    short: "Out",
    color: "var(--chart-series-2)",
  },
  {
    key: "input",
    costKey: "inputCost",
    className: "usage-token-input",
    labelKey: "usage.breakdown.input",
    hintKey: "usage.details.userToolInputTokens",
    short: "In",
    color: "var(--chart-series-3)",
  },
  {
    key: "cacheWrite",
    costKey: "cacheWriteCost",
    className: "usage-token-cache-write",
    labelKey: "usage.breakdown.cacheWrite",
    hintKey: "usage.details.tokensWrittenToCache",
    short: "CW",
    color: "var(--chart-series-4)",
  },
  {
    key: "cacheRead",
    costKey: "cacheReadCost",
    className: "usage-token-cache-read",
    labelKey: "usage.breakdown.cacheRead",
    hintKey: "usage.details.tokensReadFromCache",
    short: "CR",
    color: "var(--chart-series-1)",
  },
] as const;
