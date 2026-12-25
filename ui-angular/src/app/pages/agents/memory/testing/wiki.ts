import type { WikiImportInsights, WikiOverview } from "@ui/pages/agents/memory/wiki-resources.ts";

/** Test support only: what a small wiki answers. */
export const IMPORTED_CHAT: WikiImportInsights["clusters"][number]["items"][number] = {
  pagePath: "sources/chatgpt-2026-04-10-alpha.md",
  title: "BA flight receipts process",
  riskLevel: "low",
  riskReasons: [],
  labels: ["domain/personal", "area/travel", "topic/travel"],
  topicKey: "topic/travel",
  topicLabel: "Travel",
  digestStatus: "available",
  activeBranchMessages: 4,
  userMessageCount: 2,
  assistantMessageCount: 2,
  firstUserLine: "how do i get receipts?",
  lastUserLine: "that option does not exist",
  assistantOpener: "Use the BA request-a-receipt flow first.",
  summary: "Use the BA request-a-receipt flow first.",
  candidateSignals: ["prefers direct airline receipts"],
  correctionSignals: [],
  preferenceSignals: ["prefers direct airline receipts"],
  updatedAt: "2026-04-10T10:00:00.000Z",
};

export const INSIGHTS: WikiImportInsights = {
  sourceType: "chatgpt",
  totalItems: 2,
  totalClusters: 2,
  truncated: false,
  clusters: [
    {
      key: "topic/travel",
      label: "Travel",
      itemCount: 1,
      highRiskCount: 0,
      withheldCount: 0,
      preferenceSignalCount: 1,
      items: [IMPORTED_CHAT],
    },
    {
      key: "topic/health",
      label: "Health",
      itemCount: 1,
      highRiskCount: 1,
      withheldCount: 1,
      preferenceSignalCount: 0,
      items: [
        {
          ...IMPORTED_CHAT,
          pagePath: "sources/chatgpt-2026-04-10-health.md",
          title: "Migraine Medication Advice",
          riskLevel: "high",
          riskReasons: ["health"],
          topicKey: "topic/health",
          topicLabel: "Health",
          digestStatus: "withheld",
          summary: "Sensitive health chat withheld because it touches health.",
          candidateSignals: [],
          preferenceSignals: [],
        },
      ],
    },
  ],
};

export const WIKI_PAGE: WikiOverview["clusters"][number]["items"][number] = {
  pagePath: "syntheses/travel-system.md",
  title: "Travel system",
  kind: "synthesis",
  claimCount: 2,
  questionCount: 1,
  contradictionCount: 1,
  claims: ["Prefers direct receipts from airlines.", "Travel admin friction keeps showing up."],
  questions: ["Should flight receipts be standardized into one process?"],
  contradictions: ["Old BA receipts guidance may now be stale."],
  snippet: "Recurring travel admin friction across imported chats.",
  updatedAt: "2026-04-10T10:00:00.000Z",
};

export const OVERVIEW: WikiOverview = {
  totalItems: 1,
  totalPages: 2,
  truncated: false,
  pageCounts: { synthesis: 1, entity: 0, concept: 0, source: 1, report: 0 },
  totalClaims: 2,
  totalQuestions: 1,
  totalContradictions: 1,
  clusters: [
    {
      key: "synthesis",
      label: "Syntheses",
      itemCount: 1,
      claimCount: 2,
      questionCount: 1,
      contradictionCount: 1,
      items: [WIKI_PAGE],
    },
  ],
};

export const REPORTS: WikiOverview = {
  ...OVERVIEW,
  totalPages: 1,
  totalClaims: 0,
  totalQuestions: 0,
  totalContradictions: 0,
  clusters: [
    {
      key: "report",
      label: "Reports",
      itemCount: 1,
      claimCount: 0,
      questionCount: 0,
      contradictionCount: 0,
      items: [
        {
          ...WIKI_PAGE,
          pagePath: "reports/weekly-stock.md",
          title: "Weekly stock report",
          kind: "report",
          claims: [],
          questions: [],
          contradictions: [],
        },
      ],
    },
  ],
};
