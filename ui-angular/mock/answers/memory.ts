import type { DoctorMemoryStatusPayload } from "../../generated/repo/packages/gateway-protocol/src/doctor-memory.d.ts";
import type {
  MemoryMigrationItem,
  MemoryMigrationProviderPlan,
  MigrationsMemoryApplyResult,
  MigrationsMemoryPlanResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import type {
  WikiImportInsights,
  WikiOverview,
  WikiPagePreview,
} from "../../generated/repo/ui/src/pages/agents/memory/wiki-resources.d.ts";
import type {
  SessionBackfillGatewayResult,
  SessionBackfillRollbackResult,
} from "../../generated/repo/ui/src/pages/memory-import/view-types.d.ts";
import {
  type Answers,
  DAY,
  digest,
  HOUR,
  MINUTE,
  optionalText,
  type Params,
  Refusal,
  strings,
  text,
  type World,
} from "./kit.ts";

const WORKSPACE = "/Users/demo/Projects/openclaw";

type WikiPage = WikiOverview["clusters"][number]["items"][number];
type Insight = WikiImportInsights["clusters"][number]["items"][number];

const sum = <T>(items: readonly T[], count: (item: T) => number): number =>
  items.reduce((total, item) => total + count(item), 0);

function wikiPages(at: (age: number) => string): WikiPage[] {
  const page = (
    kind: WikiPage["kind"],
    pagePath: string,
    title: string,
    age: number,
    more: Partial<WikiPage> = {},
  ): WikiPage => {
    const { claims = [], questions = [], contradictions = [] } = more;
    return {
      pagePath,
      title,
      kind,
      updatedAt: at(age),
      ...more,
      claims,
      questions,
      contradictions,
      claimCount: claims.length,
      questionCount: questions.length,
      contradictionCount: contradictions.length,
    };
  };
  return [
    page("synthesis", "syntheses/release-process.md", "How releases go out", 5 * HOUR, {
      claims: [
        "Release notes start with breaking changes.",
        "A release needs one green run of the full checks.",
      ],
      questions: ["Who signs the desktop builds while Colin is away?"],
      contradictions: ["An older note says that the beta goes out on Tuesdays."],
      snippet: "What several sessions say about the release branch, collected in one place.",
    }),
    page("synthesis", "syntheses/travel.md", "Travel habits", 3 * DAY, {
      claims: ["Prefers trains for less than five hours."],
      snippet: "Seats, receipts and the usual connections.",
    }),
    page("entity", "entities/mac-studio.md", "Mac Studio", DAY, {
      claims: ["Runs the long builds."],
      snippet: "The computer under the desk, reachable as a device of this Gateway.",
    }),
    page("entity", "entities/colin.md", "Colin", 6 * DAY, {
      claims: ["Owns the desktop builds."],
      snippet: "Colleague, reachable on Telegram.",
    }),
    page("concept", "concepts/render-guard.md", "Render guard", 2 * DAY, {
      claims: ["Keeps a chat row from rendering twice."],
      questions: ["Is the guard still needed after the rewrite?"],
      snippet: "Why the sidebar compares revisions before it draws.",
    }),
  ];
}

function importedChats(at: (age: number) => string): Insight[] {
  const chat: Insight = {
    pagePath: "sources/chatgpt-flight-receipts.md",
    title: "Receipts for flights",
    riskLevel: "low",
    riskReasons: [],
    labels: ["domain/personal", "area/travel", "topic/travel"],
    topicKey: "topic/travel",
    topicLabel: "Travel",
    digestStatus: "available",
    activeBranchMessages: 6,
    userMessageCount: 3,
    assistantMessageCount: 3,
    firstUserLine: "How do I get a receipt for a flight I took last year?",
    lastUserLine: "That form works, thanks.",
    assistantOpener: "Airlines keep the receipts, not the booking site.",
    summary: "Ask the airline for receipts, because the booking site deletes them.",
    candidateSignals: ["prefers receipts straight from the airline"],
    correctionSignals: [],
    preferenceSignals: ["prefers receipts straight from the airline"],
    updatedAt: at(12 * DAY),
  };
  return [
    chat,
    {
      ...chat,
      pagePath: "sources/chatgpt-train-connections.md",
      title: "Train connections",
      firstUserLine: "Which train do I need for a meeting at ten?",
      lastUserLine: "Then I take the earlier one.",
      assistantOpener: "The one at 6:12 leaves enough time for a delay.",
      summary: "Plans one earlier connection when a meeting is important.",
      candidateSignals: ["plans one earlier connection"],
      preferenceSignals: ["plans one earlier connection"],
      updatedAt: at(15 * DAY),
    },
    {
      ...chat,
      pagePath: "sources/chatgpt-medication.md",
      title: "Question about medication",
      riskLevel: "high",
      riskReasons: ["health"],
      labels: ["domain/personal", "area/health", "topic/health"],
      topicKey: "topic/health",
      topicLabel: "Health",
      digestStatus: "withheld",
      firstUserLine: undefined,
      lastUserLine: undefined,
      assistantOpener: undefined,
      summary: "The summary is withheld because the chat is about health.",
      candidateSignals: [],
      preferenceSignals: [],
      updatedAt: at(20 * DAY),
    },
  ];
}

const CLUSTERS: readonly { key: WikiPage["kind"]; label: string }[] = [
  { key: "synthesis", label: "Syntheses" },
  { key: "entity", label: "Entities" },
  { key: "concept", label: "Concepts" },
];

function wikiOverview(pages: readonly WikiPage[]): WikiOverview {
  const count = (kind: WikiPage["kind"]) => pages.filter((page) => page.kind === kind).length;
  return {
    totalItems: pages.length,
    totalPages: pages.length + 3,
    pageCounts: {
      synthesis: count("synthesis"),
      entity: count("entity"),
      concept: count("concept"),
      source: 3,
      report: 0,
    },
    totalClaims: sum(pages, (page) => page.claimCount),
    totalQuestions: sum(pages, (page) => page.questionCount),
    totalContradictions: sum(pages, (page) => page.contradictionCount),
    clusters: CLUSTERS.map(({ key, label }) => {
      const items = pages.filter((page) => page.kind === key);
      return {
        key,
        label,
        items,
        itemCount: items.length,
        claimCount: sum(items, (page) => page.claimCount),
        questionCount: sum(items, (page) => page.questionCount),
        contradictionCount: sum(items, (page) => page.contradictionCount),
        updatedAt: items[0]?.updatedAt,
      };
    }),
    truncated: false,
  };
}

function importInsights(chats: readonly Insight[]): WikiImportInsights {
  const topics = [...new Set(chats.map((chat) => chat.topicKey))];
  return {
    sourceType: "chatgpt",
    totalItems: chats.length,
    totalClusters: topics.length,
    truncated: false,
    clusters: topics.map((key) => {
      const items = chats.filter((chat) => chat.topicKey === key);
      return {
        key,
        label: items[0]?.topicLabel ?? key,
        items,
        itemCount: items.length,
        highRiskCount: items.filter((chat) => chat.riskLevel === "high").length,
        withheldCount: items.filter((chat) => chat.digestStatus === "withheld").length,
        preferenceSignalCount: sum(items, (chat) => chat.preferenceSignals.length),
        updatedAt: items[0]?.updatedAt,
      };
    }),
  };
}

/** Memory: its status, the wiki of an agent, and the import from other assistants and sessions. */
export function memoryAnswers({ now }: World): Answers {
  const at = (age: number) => new Date(now - age).toISOString();
  const pages = wikiPages(at);
  const chats = importedChats(at);

  const imported = new Map<string, Set<string>>();
  const migrationItem = (id: string, details: Record<string, string>): MemoryMigrationItem => ({
    id,
    status: "planned",
    source: `${details.root}/${id}`,
    target: `${WORKSPACE}/memory/imports/${id.replaceAll("/", "-")}`,
    details,
  });
  const claude = { root: "/Users/demo/.claude/projects/openclaw/memory", collectionId: "openclaw", sourceLabel: "openclaw" };
  const notes = { root: "/Users/demo/.claude/projects/notes/memory", collectionId: "notes", sourceLabel: "notes" };
  const codex = { root: "/Users/demo/.codex/memories", collectionId: "consolidated", sourceLabel: "Consolidated memory" };
  const sources = [
    {
      providerId: "claude",
      label: "Claude Code",
      description: "Auto-memory of the projects on this computer.",
      source: "/Users/demo/.claude/projects",
      items: [
        migrationItem("MEMORY.md", claude),
        migrationItem("release-process.md", claude),
        migrationItem("test-commands.md", claude),
        migrationItem("reading-list.md", notes),
      ],
    },
    {
      providerId: "codex",
      label: "Codex",
      description: "Consolidated memory.",
      source: codex.root,
      items: [migrationItem("MEMORY.md", codex), migrationItem("memory_summary.md", codex)],
    },
  ];
  const summary = (items: readonly MemoryMigrationItem[]): MigrationsMemoryApplyResult["summary"] => {
    const count = (status: MemoryMigrationItem["status"]) =>
      items.filter((item) => item.status === status).length;
    return {
      total: items.length,
      planned: count("planned"),
      migrated: count("migrated"),
      skipped: count("skipped"),
      conflicts: count("conflict"),
      errors: count("error"),
      sensitive: 0,
    };
  };
  const plan = (agentId: string, overwrite: boolean): MigrationsMemoryPlanResult => ({
    agentId,
    workspace: WORKSPACE,
    providers: sources.map(({ items, ...provider }): MemoryMigrationProviderPlan => {
      const done = imported.get(`${agentId}/${provider.providerId}`);
      const planned = items.map((item) =>
        done?.has(item.id) && !overwrite
          ? {
              ...item,
              status: "conflict" as const,
              reason: "target exists",
              message: "A file with this name is already in the workspace.",
            }
          : item,
      );
      return {
        ...provider,
        found: true,
        target: WORKSPACE,
        confidence: "high",
        planFingerprint: digest(`${agentId}/${provider.providerId}/${overwrite}/${done?.size ?? 0}`),
        summary: summary(planned),
        items: planned,
      };
    }),
  });

  const days = Array.from({ length: 6 }, (_, index) => ({
    day: at((index + 2) * DAY).slice(0, 10),
    candidateCount: 4 - (index % 3),
    sample: ["Release notes start with breaking changes.", "The staging site needs the VPN."],
  }));
  const backfilled = new Map<string, number>();
  function backfill(params: Params, apply: boolean): SessionBackfillGatewayResult {
    const agentId = text(params, "agentId");
    const from = optionalText(params, "from") ?? "";
    const to = optionalText(params, "to") ?? "9999";
    const limit = typeof params.limitDays === "number" ? params.limitDays : days.length;
    const done = backfilled.get(agentId) ?? 0;
    const open = days.slice(done).filter(({ day }) => day >= from && day <= to);
    const perDay = open.slice(0, limit);
    const candidates = sum(perDay, ({ candidateCount }) => candidateCount);
    if (apply) backfilled.set(agentId, done + perDay.length);
    return {
      days: perDay.length,
      candidates,
      perDay,
      staged: apply ? candidates : 0,
      cursor: {
        advanced: apply && candidates > 0,
        exhausted: perDay.length === open.length,
        hasMore: perDay.length < open.length,
      },
    };
  }

  return {
    "doctor.memory.status": (params) =>
      ({
        agentId: optionalText(params, "agentId") ?? "main",
        searchRuntimeRegistered: true,
        provider: "openai",
        health: { status: "ready" },
        embedding: { ok: true, checked: true, cached: true, checkedAtMs: now - 5 * MINUTE },
      }) satisfies DoctorMemoryStatusPayload,
    "memory.knowledgeImport.start": () => ({ blocked: null }),
    "memory.sessionBackfill.preview.markdown": (params) => backfill(params, false),
    "memory.sessionBackfill.apply.markdown": (params) => backfill(params, true),
    "memory.sessionBackfill.rollback.markdown": (params) => {
      const agentId = text(params, "agentId");
      const removed = days.slice(0, backfilled.get(agentId) ?? 0);
      backfilled.delete(agentId);
      return {
        removedStagedEntries: sum(removed, ({ candidateCount }) => candidateCount),
      } satisfies SessionBackfillRollbackResult;
    },
    "migrations.memory.plan": (params) => plan(text(params, "agentId"), params.overwrite === true),
    "migrations.memory.apply": (params) => {
      const agentId = text(params, "agentId");
      const providerId = text(params, "providerId");
      const planned = plan(agentId, params.overwrite === true).providers.find(
        (provider) => provider.providerId === providerId,
      );
      if (!planned?.source || planned.planFingerprint !== params.planFingerprint) {
        throw new Refusal("The memory files changed since the preview. Review them again.");
      }
      const ids = strings(params.itemIds);
      const items = planned.items
        .filter((item) => ids.includes(item.id))
        .map((item) => (item.status === "planned" ? { ...item, status: "migrated" as const } : item));
      const key = `${agentId}/${providerId}`;
      imported.set(key, new Set([...(imported.get(key) ?? []), ...ids]));
      return {
        providerId,
        source: planned.source,
        target: planned.target,
        summary: summary(items),
        items,
        backupPath: `${WORKSPACE}/.openclaw/backups/memory-import`,
        reportDir: `${WORKSPACE}/.openclaw/reports/memory-import`,
      } satisfies MigrationsMemoryApplyResult;
    },
    "wiki.overview": () => wikiOverview(pages),
    "wiki.importInsights": () => importInsights(chats),
    "wiki.get": (params) => {
      const lookup = text(params, "lookup");
      const page = [...pages, ...chats].find((entry) => entry.pagePath === lookup);
      if (!page) throw new Refusal(`wiki page not found: ${lookup}`);
      const lines = [
        `# ${page.title}`,
        "",
        "claims" in page ? (page.snippet ?? "") : page.summary,
        ...("claims" in page
          ? ["", "## Claims", "", ...page.claims.map((claim) => `- ${claim}`)]
          : []),
      ];
      return {
        title: page.title,
        path: page.pagePath,
        content: `${lines.join("\n")}\n`,
        totalLines: lines.length,
        updatedAt: page.updatedAt,
      } satisfies WikiPagePreview;
    },
  };
}
