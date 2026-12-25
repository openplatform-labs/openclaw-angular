import { computed, linkedSignal, type Signal } from "@angular/core";
import { buildContextBudgetCategories } from "@openclaw-src/shared/context-budget-categories.js";
import {
  formatPromptCacheHitRate,
  latestRunUsage,
} from "@openclaw-src/shared/prompt-cache-hit-rate.js";
import { normalizeBasePath } from "@ui/app-route-paths.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { GatewaySessionRow, ModelCatalogResult } from "@ui/api/types.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import {
  formatCompactMs,
  formatCompactTokenCount,
  formatCost,
  formatCountdown,
} from "@ui/lib/format.ts";
import type { ProviderUsageDisplayProps } from "@ui/lib/provider-quota-summary.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionCostTotal } from "@ui/lib/session-context-report.ts";
import type { ChatSessionStateSnapshot } from "@ui/pages/chat/chat-session-state-snapshot.ts";
import { getContextNoticeViewModel } from "@ui/pages/chat/components/chat-composer-context-model.ts";
import type { CompactionStatus } from "@ui/pages/chat/tool-stream-contract.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { createContextCompact, type ContextCompact } from "./context-compact";
import { CONTEXT_LABELS, createContextReport } from "./context-report";
import {
  hasSubscription,
  resolveQuota,
  resolveQuotaRows,
  sessionProviders,
  type QuotaRow,
} from "./quota";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

/** Port of ContextNoticeProps in ui/src. */
export interface ContextUsageOptions {
  /** The last known use, shown before the session is read. */
  readonly contextUsage?: ChatSessionStateSnapshot["contextUsage"];
  readonly messages?: readonly unknown[];
  readonly providerUsage?: ProviderUsageDisplayProps;
  readonly accountSelection?: ModelCatalogResult["accountSelection"] | null;
  readonly session?: GatewaySessionRow;
  readonly gateway?: ApplicationGateway;
  readonly agentId?: string;
  /** Shows the breakdown beside the chat. */
  readonly onOpenContext?: () => void;
  readonly connected?: boolean;
  readonly onCompact?: () => void | Promise<unknown>;
  readonly compactionStatus?: CompactionStatus | null;
  readonly runActive?: boolean;
}

export type ContextUse = NonNullable<ReturnType<typeof getContextNoticeViewModel>>;

/** The ring in the composer. */
export interface ContextRing {
  /** Zero while only the limits of the provider are known. */
  readonly percent: number;
  readonly warning: boolean;
  /** CSS colours. Undefined without a known use. */
  readonly color: string | undefined;
  readonly background: string | undefined;
  readonly label: string;
  readonly title: string;
}

type UsageColumn = "input" | "output" | "cache" | "cost";

export interface UsageTable {
  readonly label: string;
  readonly heading: string;
  readonly columns: readonly {
    readonly id: UsageColumn;
    readonly label: string;
    readonly title: string | undefined;
  }[];
  readonly rows: readonly {
    readonly id: "run" | "session";
    readonly label: string;
    /** The tokens, where no column shows them. */
    readonly title: string | undefined;
    readonly cells: readonly { readonly text: string; readonly title: string | undefined }[];
  }[];
  readonly promptCache: {
    readonly label: string;
    readonly hint: string;
    readonly text: string;
    /** Nothing is kept warm. */
    readonly muted: boolean;
  } | null;
}

/** The parts that fill the context, or the whole as one bar while they are not known. */
export interface ContextBreakdown {
  readonly loading: boolean;
  readonly blockedReason: string | undefined;
  /** Null while it loads. */
  readonly total: {
    readonly used: number;
    readonly limit: number;
    readonly label: string;
    readonly text: string;
    readonly percent: number;
  } | null;
  readonly categories: readonly {
    readonly id: keyof typeof CONTEXT_LABELS;
    readonly label: string;
    readonly tokens: string;
    readonly percent: number;
  }[];
}

export interface ContextPanelView {
  readonly label: string;
  /** Null when only the limits of the provider are known. */
  readonly context: {
    readonly heading: string;
    readonly value: string;
    /** Null where no Gateway or session can say it. */
    readonly breakdown: ContextBreakdown | null;
    readonly usage: UsageTable;
  } | null;
  readonly quota: {
    readonly provider: string;
    readonly account: string;
    readonly plan: string;
    readonly usageHref: string;
    readonly usageLabel: string;
    readonly rows: readonly QuotaRow[];
  } | null;
  /** The limits are known, but not whose they are. */
  readonly quotaUnknown: string | undefined;
}

export interface ContextUsage {
  /** Null when there is nothing to show. */
  readonly ring: Signal<ContextRing | null>;
  readonly open: Signal<boolean>;
  setOpen(open: boolean): void;
  /** Null until it was opened once. */
  readonly panel: Signal<ContextPanelView | null>;
  readonly compact: ContextCompact;
  /** Closes the panel and shows the breakdown beside the chat. Null where there is none. */
  readonly openContext: Signal<(() => void) | null>;
}

const contextCost = (value: number) => formatCost(value).replace(/(\.\d{2})0$/, "$1");

const percentOf = (part: number, whole: number) => Math.min(100, (part / whole) * 100);

/** What the last answer and the whole session used. */
function resolveUsageTable(
  use: ContextUse,
  total: SessionCostTotal | null,
  latest: ReturnType<typeof latestRunUsage> | undefined,
  options: { readonly showCosts: boolean; readonly promptCache: UsageTable["promptCache"] },
): UsageTable {
  const { showCosts } = options;
  const optional: UsageColumn[] = [];
  if ((latest?.cacheHitRate ?? total?.cacheHitRate) != null) {
    optional.push("cache");
  }
  if (showCosts && (use.cost !== null || total !== null)) {
    optional.push("cost");
  }
  const columns: readonly UsageColumn[] = optional.length > 0 ? optional : ["input", "output"];
  const costTitle = Object.entries(latest?.costs ?? {})
    .flatMap(([key, cost]) => (cost ? [`${t(`usage.breakdown.${key}`)} ${contextCost(cost)}`] : []))
    .join(" · ");
  const row = (session: SessionCostTotal | null): UsageTable["rows"][number] => {
    // Some requests of the session have no known price or size.
    const bound = (value: string) => (session?.partial ? `≥ ${value}` : value);
    const tokens = (key: "input" | "output") => {
      const value = (session ?? use)[key];
      return bound(value === null ? t("usage.common.emptyValue") : formatCompactTokenCount(value));
    };
    const cost = () => {
      if (session?.unpriced) {
        return t("chat.composer.contextUsage.unpriced");
      }
      const usd = session ? session.usd : use.cost;
      return usd === null ? "—" : bound(contextCost(usd));
    };
    return {
      id: session ? "session" : "run",
      label: t(
        session
          ? "chat.composer.contextUsage.sessionTotal"
          : "chat.composer.contextUsage.latestRun",
      ),
      title: columns.includes("input")
        ? undefined
        : `${t("chat.composer.contextUsage.inputShort")} ${tokens("input")} · ${t("chat.composer.contextUsage.outputShort")} ${tokens("output")}`,
      cells: columns.map((column) => ({
        text:
          column === "cache"
            ? formatPromptCacheHitRate(
                session ? session.cacheHitRate : (latest?.cacheHitRate ?? null),
              )
            : column === "cost"
              ? cost()
              : tokens(column),
        title: !session && column === "cost" ? costTitle || undefined : undefined,
      })),
    };
  };
  return {
    label: t("chat.composer.contextUsage.title"),
    heading: t("tabs.usage"),
    columns: columns.map((id) => ({
      id,
      label: t(`chat.composer.contextUsage.${id}Short`),
      title: id === "cache" ? t("chat.composer.contextUsage.cacheHitRate") : undefined,
    })),
    rows: total ? [row(null), row(total)] : [row(null)],
    promptCache: options.promptCache,
  };
}

function promptCacheText(expiresAt: number, now: number, runActive: boolean) {
  if (runActive) {
    return { text: "—", muted: true };
  }
  if (expiresAt <= now) {
    return { text: t("chat.composer.contextUsage.cacheExpired"), muted: true };
  }
  return {
    text:
      expiresAt - now > 5 * 60_000
        ? t("chat.composer.contextUsage.cacheWarmUntil", { time: formatCompactMs(expiresAt) })
        : t("chat.composer.contextUsage.cacheWarmFor", { time: formatCountdown(expiresAt, now) }),
    muted: false,
  };
}

/**
 * The ring that shows how full the context of a session is, and its panel. Opening the panel
 * reads the breakdown, closing it stops the clock and the reads.
 *
 * Port of ui/src/pages/chat/components/chat-composer-context.tsx, chat-composer-context-panel.tsx
 * and chat-context-breakdown.tsx. Create it in an injection context.
 */
export function createContextUsage(options: Signal<ContextUsageOptions>): ContextUsage {
  const use = computed(() => {
    const { session, contextUsage } = options();
    return getContextNoticeViewModel(
      session,
      session?.totalTokens === undefined && session?.totalTokensFresh === undefined
        ? contextUsage
        : undefined,
    );
  });
  const providers = computed(() => {
    const { session, providerUsage } = options();
    return sessionProviders(session?.modelProvider, providerUsage);
  });
  const quota = computed(() => resolveQuota(providers(), options().accountSelection));
  const shown = computed(() => use() !== null || quota().status !== "unavailable");
  /** The ring takes its panel with it, and comes back closed. */
  const closed = { source: shown, computation: () => false };
  const open = linkedSignal(closed);
  const visited = linkedSignal(closed);
  const compact = createContextCompact(
    computed(() => {
      const { onCompact, compactionStatus, runActive, connected } = options();
      return { onCompact, compactionStatus, runActive, connected: connected !== false };
    }),
  );
  const report = createContextReport({
    target: computed(() => {
      const { gateway, session, agentId } = options();
      const current = use();
      return visited() && gateway && session && current
        ? { gateway, session, agentId, used: current.used }
        : null;
    }),
    presented: open.asReadonly(),
  });
  const now = createVisibleTime(1_000, {
    active: () => open() && options().session?.promptCacheExpiresAt !== undefined,
  });

  const showCosts = computed(() => !quota().group && !hasSubscription(providers()));
  const latest = computed(() =>
    open() && use() ? latestRunUsage(options().messages, showCosts()) : undefined,
  );
  const promptCache = computed((): UsageTable["promptCache"] => {
    const { session, runActive } = options();
    const expiresAt = session?.promptCacheExpiresAt;
    return expiresAt === undefined
      ? null
      : {
          label: t("chat.composer.contextUsage.promptCache"),
          hint: t("chat.composer.contextUsage.cacheWarmHint"),
          ...promptCacheText(expiresAt, now(), runActive === true),
        };
  });
  const breakdown = computed((): ContextBreakdown | null => {
    const snapshot = report.snapshot();
    const current = use();
    if (!snapshot || !current) {
      return null;
    }
    const { used, limit, approximate } = current;
    const loading = snapshot.loading && !snapshot.report;
    return {
      loading,
      blockedReason: snapshot.blockedReason,
      total:
        loading || snapshot.report
          ? null
          : {
              used: Math.min(used, limit),
              limit,
              label: t("chat.sessionDetails.context"),
              text: t("chat.sessionDetails.contextExactCount", {
                used: (approximate ? "~" : "") + formatCompactTokenCount(used),
                limit: formatCompactTokenCount(limit),
              }),
              percent: percentOf(used, limit),
            },
      categories: snapshot.report
        ? buildContextBudgetCategories(snapshot.report, used).map(({ id, tokens }) => ({
            id,
            label: t(CONTEXT_LABELS[id]),
            tokens:
              tokens === null
                ? t("chat.sessionDetails.contextUnverified")
                : `~${formatCompactTokenCount(tokens)}`,
            percent: percentOf(tokens ?? 0, limit),
          }))
        : [],
    };
  });

  return {
    ring: computed(() => {
      if (!shown()) {
        return null;
      }
      const current = use();
      const about = current?.approximate ? "~" : "";
      return {
        percent: current?.pct ?? 0,
        warning: current?.warning === true,
        color: current?.color,
        background: current?.bg,
        label: current
          ? t("chat.composer.contextUsage.summary", {
              used: about + formatCompactTokenCount(current.used),
              limit: formatCompactTokenCount(current.limit),
              pct: `${about}${current.pct}`,
            })
          : t("chat.usageRemaining"),
        title: current
          ? t("chat.composer.contextUsage.percentUsed", { pct: `${about}${current.pct}` })
          : t("chat.usageRemaining"),
      };
    }),
    open: open.asReadonly(),
    setOpen(next) {
      open.set(next);
      if (next) {
        visited.set(true);
      }
    },
    panel: computed(() => {
      if (!visited()) {
        return null;
      }
      const current = use();
      const { status, group } = quota();
      return {
        label: t("chat.composer.contextUsage.title"),
        context: current && {
          heading: t(
            current.fromLastPrompt
              ? "chat.composer.contextUsage.promptBudget"
              : "chat.composer.contextUsage.contextWindow",
          ),
          value: `${current.detail} · ${current.approximate ? "~" : ""}${current.pct}%`,
          breakdown: breakdown(),
          usage: resolveUsageTable(current, report.snapshot()?.cost ?? null, latest(), {
            showCosts: showCosts(),
            promptCache: promptCache(),
          }),
        },
        quota: group
          ? {
              provider: group.providers[0] ?? group.displayName,
              account: group.accountEmail ?? group.displayName,
              plan: group.plan || t("tabs.usage"),
              usageHref: `${normalizeBasePath(options().providerUsage?.basePath ?? "")}/usage`,
              usageLabel: t("chat.composer.contextUsage.openUsage"),
              rows: resolveQuotaRows(group),
            }
          : null,
        quotaUnknown:
          status === "unknown" ? t("chat.composer.contextUsage.quotaAccountUnknown") : undefined,
      };
    }),
    compact,
    openContext: computed(() => {
      const { onOpenContext } = options();
      return onOpenContext
        ? () => {
            open.set(false);
            onOpenContext();
          }
        : null;
    }),
  };
}
