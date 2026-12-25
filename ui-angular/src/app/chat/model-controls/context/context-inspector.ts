import { computed, linkedSignal, signal, untracked, type Signal } from "@angular/core";
import {
  buildContextBudgetCategories,
  buildDeferredContextGroups,
  type ContextCategory,
  type ContextEntry,
  type ContextGroup,
} from "@openclaw-src/shared/context-budget-categories.js";
import { foldSearchCase } from "@openclaw-src/shared/search-case.js";
import { readSessionMessageSequence } from "@openclaw/gateway-client/browser";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { resolveToolCallView } from "@ui/lib/chat/tool-call-view.ts";
import { resolveToolDisplay } from "@ui/lib/chat/tool-display.ts";
import { formatCompactTokenCount } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { contextGrowthSteps } from "@ui/pages/chat/chat-context-growth.ts";
import { nativeHistoryMessagePosition } from "@ui/pages/chat/chat-history-pagination.ts";
import { transcriptMessageSourceKey } from "@ui/pages/chat/chat-thread-item-identity.ts";
import { getContextNoticeViewModel } from "@ui/pages/chat/components/chat-composer-context-model.ts";
import {
  commandPreview,
  resolveToolRowVerb,
} from "@ui/pages/chat/components/chat-tool-row-presentation.ts";
import type { CompactionStatus } from "@ui/pages/chat/tool-stream-contract.ts";
import { parkedSignal } from "../../../core/adapters/owner-signal";
import { createTimeout } from "../../../core/adapters/timers";
import { createContextCompact, type ContextCompact } from "./context-compact";
import { CONTEXT_LABELS, createContextReport } from "./context-report";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

const GROUP_LABELS = {
  "agent-workspace": "chat.sessionDetails.contextAgentWorkspace",
  "execution-project": "chat.sessionDetails.contextProject",
  personal: "chat.sessionDetails.contextPersonal",
  other: "chat.sessionDetails.contextOtherFiles",
  openclaw: "chat.sessionDetails.contextSystemTools",
  mcp: "chat.sessionDetails.contextMcpTools",
  client: "chat.sessionDetails.contextClientTools",
  "unknown-tools": "chat.sessionDetails.contextTools",
  "latest-steps": "chat.sessionDetails.contextLatestSteps",
  "earlier-steps": "chat.sessionDetails.contextEarlierSteps",
} as const satisfies Record<ContextGroup["kind"], string>;

const CATEGORIES = ["messages", "files", "tools", "skills", "system"] as const;
type RowId = (typeof CATEGORIES)[number] | "deferred";

const SEARCH_LABELS: Partial<Record<RowId, string>> = {
  skills: "chat.sessionDetails.contextSearchSkills",
  files: "chat.sessionDetails.contextSearchFiles",
  tools: "chat.sessionDetails.contextSearchTools",
  deferred: "chat.sessionDetails.contextSearchTools",
};

/** A longer list shows its first rows, and gets a search with the others. */
const LONG_LIST = 20;
const FIRST_ROWS = 8;

type EntryKey = string | object;

/** Port of ContextPageDetails in ui/src. */
export interface ContextInspectorDetails {
  readonly selectedSession?: GatewaySessionRow;
  readonly currentAgentId?: string | null;
  readonly gateway?: ApplicationGateway;
  readonly messages?: readonly unknown[];
  readonly runActive?: boolean;
  readonly onCompact?: () => void | Promise<unknown>;
  readonly compactionStatus?: CompactionStatus | null;
}

export interface ContextInspectorEntry {
  /** Stays the same for a tool call while older messages are loaded. */
  readonly key: EntryKey;
  readonly name: string;
  /** The folder of a file. */
  readonly folder: string | undefined;
  readonly title: string;
  readonly tokens: string;
  readonly unverified: string | undefined;
}

export interface ContextInspectorRow {
  readonly id: RowId;
  readonly label: string;
  /** Loaded only when the model asks for it, so it takes no room yet. */
  readonly deferred: boolean;
  readonly title: string | undefined;
  readonly count: number;
  readonly tokens: string;
  /** Of the bar. */
  readonly percent: number;
  readonly highlighted: boolean;
  /** Undefined when there is nothing to unfold. */
  readonly expanded: boolean | undefined;
  readonly disabled: boolean;
  /** Null while it is closed. */
  readonly list: {
    readonly search: {
      readonly label: string;
      readonly placeholder: string;
      readonly query: string;
    } | null;
    readonly groups: readonly {
      readonly key: string;
      readonly heading: string | undefined;
      readonly path: string | undefined;
      readonly entries: readonly ContextInspectorEntry[];
    }[];
    readonly noMatches: string | undefined;
    readonly showAll: string | undefined;
  } | null;
}

export type ContextInspectorView =
  | {
      readonly state: "empty";
      readonly heading: string;
      readonly message: string;
      readonly retry: { readonly label: string; run(): void } | undefined;
    }
  | {
      readonly state: "ready";
      readonly heading: string;
      readonly loading: boolean;
      readonly refresh: {
        readonly label: string;
        readonly disabled: boolean;
        readonly running: boolean;
      };
      readonly used: string;
      readonly limit: string;
      readonly exact: string;
      readonly percent: string;
      readonly warning: boolean;
      readonly meter: {
        readonly label: string;
        readonly value: number;
        readonly max: number;
        readonly text: string;
      };
      readonly free: string;
      readonly reserve: { readonly text: string; readonly title: string } | undefined;
      /** The tokens of the last answer. */
      readonly latest: { readonly label: string; readonly parts: readonly LatestPart[] } | null;
      readonly highlighting: boolean;
      readonly rows: readonly ContextInspectorRow[];
    };

type LatestPart = { readonly value: string; readonly label: string };

export interface ContextInspector {
  readonly view: Signal<ContextInspectorView>;
  readonly compact: ContextCompact;
  refresh(): void;
  toggle(id: RowId): void;
  /** Closes the open row. The view focuses its button. Null when none was open. */
  closeRow(): RowId | null;
  /** Null when the pointer or the focus left. */
  point(id: RowId | null): void;
  showAll(): void;
  search(query: string): void;
}

function unpositionedStepKey(source: object): string | null {
  const key = transcriptMessageSourceKey(source);
  const sequence = key?.startsWith("id:") ? readSessionMessageSequence(source) : null;
  return sequence === null ? key : `seq-id:${sequence}:${key}`;
}

/** The tool calls that made the context grow, the largest first. */
function stepGroups(messages: readonly unknown[]): ContextGroup<EntryKey>[] {
  const { steps, latestStart } = contextGrowthSteps(messages);
  const groups = [
    ["latest-steps", steps.slice(latestStart)],
    ["earlier-steps", steps.slice(0, latestStart)],
  ] as const;
  return groups.map(([kind, group]) => {
    const firstByKey = new Map<string, { source: object; entry: ContextEntry<EntryKey> }>();
    const entries = group
      .toSorted((left, right) => right.tokens - left.tokens)
      .flatMap(({ source, cards, tokens }) => {
        const [card] = cards;
        if (!card) {
          return [];
        }
        const call = resolveToolCallView(card);
        const verb = resolveToolRowVerb(call, "succeeded");
        const name =
          verb && call.target
            ? `${verb} ${call.target}`
            : call.command
              ? t("chat.toolCards.ranCommand", { command: commandPreview(call.command) })
              : resolveToolDisplay(card).label;
        const entry: ContextEntry<EntryKey> = {
          key: source,
          name:
            cards.length > 1
              ? t("chat.sessionDetails.contextStepMore", { name, count: String(cards.length - 1) })
              : name,
          tokens,
        };
        const position = nativeHistoryMessagePosition(source);
        const key = position
          ? `position:${position.rawSeq}:${position.source}`
          : unpositionedStepKey(source);
        const first = key !== null && !position ? firstByKey.get(key) : undefined;
        if (first) {
          // Two messages with one key: neither of them can use it.
          first.entry.key = first.source;
        } else if (key !== null) {
          entry.key = key;
          if (!position) {
            firstByKey.set(key, { source, entry });
          }
        }
        return [entry];
      });
    return { key: kind, kind, tokens: null, entries };
  });
}

function inspectorEntry(
  entry: ContextEntry<EntryKey>,
  group: ContextGroup<EntryKey> | undefined,
): ContextInspectorEntry {
  const { key, name, path, tokens } = entry;
  const prefix = group?.kind === "mcp" && group.name ? `${group.name}.` : "";
  return {
    key,
    name: prefix && name.startsWith(prefix) ? name.slice(prefix.length) : name,
    folder: path?.replace(/[\\/][^\\/]*$/, ""),
    title: path ?? name,
    tokens: tokens === null ? "—" : formatCompactTokenCount(tokens),
    unverified: tokens === null ? t("chat.sessionDetails.contextUnverified") : undefined,
  };
}

const foldText = (text: string) => foldSearchCase(text.toLocaleLowerCase()).normalize("NFC");

function resolveList(
  row: {
    id: RowId;
    label: string;
    entries: ContextEntry<EntryKey>[];
    groups?: ContextGroup<EntryKey>[];
  },
  all: boolean,
  query: string,
): NonNullable<ContextInspectorRow["list"]> {
  const { entries, groups } = row;
  const long = entries.length > LONG_LIST;
  const count = String(entries.length);
  const needle = long && all ? foldText(query.trim()) : "";
  let remaining = long && !all ? FIRST_ROWS : Infinity;
  const sources: readonly {
    key: string;
    source?: ContextGroup<EntryKey>;
    entries: typeof entries;
  }[] = groups?.map((source) => ({ key: source.key, source, entries: source.entries })) ?? [
    { key: "", entries },
  ];
  const shown = sources.flatMap(({ key, source, entries: list }) => {
    const matching = list
      .filter((entry) => !needle || foldText(`${entry.name} ${entry.path ?? ""}`).includes(needle))
      .slice(0, remaining);
    remaining -= matching.length;
    return matching.length > 0
      ? [
          {
            key,
            heading:
              source && `${t(GROUP_LABELS[source.kind])}${source.name ? ` · ${source.name}` : ""}`,
            path: source?.path,
            entries: matching.map((entry) => inspectorEntry(entry, source)),
          },
        ]
      : [];
  });
  return {
    search:
      long && all
        ? {
            label: t("chat.sessionDetails.contextSearch", { category: row.label }),
            placeholder: t(SEARCH_LABELS[row.id] ?? "chat.sessionDetails.contextSearchCount", {
              count,
              category: row.label,
            }),
            query,
          }
        : null,
    groups: shown,
    noMatches: shown.length === 0 ? t("common.multiSelect.noMatches") : undefined,
    showAll: long && !all ? t("chat.sessionDetails.contextShowAll", { count }) : undefined,
  };
}

/**
 * The page beside the chat that shows what fills the context, down to files, tools and steps. It
 * keeps what it showed while it is hidden, and starts again for another session.
 *
 * Port of ui/src/pages/chat/components/chat-context-panel.tsx. Create it in an injection context.
 */
export function createContextInspector(options: {
  readonly details: Signal<ContextInspectorDetails | undefined>;
  readonly presented: Signal<boolean>;
}): ContextInspector {
  const { presented } = options;
  const details = parkedSignal(options.details, presented);
  const identity = computed(() => {
    const current = details();
    const session = current?.selectedSession;
    return session
      ? JSON.stringify([current.currentAgentId, session.key, session.sessionId])
      : null;
  });
  const use = computed(() => getContextNoticeViewModel(details()?.selectedSession));
  const report = createContextReport({
    target: computed(() => {
      const current = details();
      const context = use();
      return current?.selectedSession && current.gateway && context
        ? {
            gateway: current.gateway,
            session: current.selectedSession,
            agentId: current.currentAgentId ?? undefined,
            used: context.used,
          }
        : null;
    }),
    presented,
  });
  const loading = computed(() => {
    const snapshot = report.snapshot();
    return Boolean(snapshot?.loading && !snapshot.report);
  });
  const connected = computed(() => presented() && report.snapshot()?.offline === false);
  const compact = createContextCompact(
    computed(() => {
      const { onCompact, compactionStatus, runActive } = details() ?? {};
      return {
        onCompact,
        compactionStatus,
        runActive,
        connected: connected(),
        busy: loading(),
        warning: use()?.warning === true,
      };
    }),
  );

  const perSession = <T>(initial: T) =>
    linkedSignal<string | null, T>({ source: identity, computation: () => initial });
  const open = perSession<RowId | null>(null);
  /** Of the open row. */
  const all = linkedSignal({ source: open, computation: () => false });
  const query = linkedSignal({ source: open, computation: () => "" });
  const highlight = signal<RowId | null>(null);
  let pointed: RowId | null = null;
  const highlighting = createTimeout(() => highlight.set(pointed));

  const steps = computed(() => stepGroups(details()?.messages ?? []));
  const categories = computed((): readonly ContextCategory<EntryKey>[] => {
    const content = report.snapshot()?.report;
    const context = use();
    if (!content || !context) {
      return CATEGORIES.map((id) => ({ id, tokens: null, entries: [] }));
    }
    return buildContextBudgetCategories(content, context.used).map((category) =>
      category.id === "messages"
        ? { ...category, entries: steps().flatMap((group) => group.entries), groups: steps() }
        : category,
    );
  });
  const deferred = computed((): ContextGroup<EntryKey>[] => {
    const content = report.snapshot()?.report;
    return content ? buildDeferredContextGroups(content) : [];
  });
  const rows = computed((): readonly ContextInspectorRow[] => {
    const limit = use()?.limit ?? 0;
    const isOpen = open();
    const waiting = loading();
    const row = (
      id: RowId,
      label: string,
      entries: ContextEntry<EntryKey>[],
      groups: ContextGroup<EntryKey>[] | undefined,
      tokens: number | null,
    ): ContextInspectorRow => ({
      id,
      label,
      deferred: id === "deferred",
      title: id === "deferred" ? t("chat.sessionDetails.contextDeferredEstimate") : undefined,
      count: entries.length,
      tokens: id === "deferred" ? "" : tokens === null ? "—" : formatCompactTokenCount(tokens),
      percent: limit > 0 ? Math.min(100, ((tokens ?? 0) / limit) * 100) : 0,
      highlighted: highlight() === id,
      expanded: entries.length > 0 ? isOpen === id : undefined,
      disabled: waiting || entries.length === 0,
      list:
        isOpen === id && entries.length > 0
          ? resolveList({ id, label, entries, groups }, all(), query())
          : null,
    });
    const groups = deferred();
    return [
      ...categories().map((category) =>
        row(
          category.id,
          t(CONTEXT_LABELS[category.id]),
          category.entries,
          category.groups,
          category.tokens,
        ),
      ),
      ...(groups.length > 0 || waiting
        ? [
            row(
              "deferred",
              t("chat.sessionDetails.contextAvailableOnDemand"),
              groups.flatMap((group) => group.entries),
              groups,
              null,
            ),
          ]
        : []),
    ];
  });

  const refresh = () => void report.refresh();
  const empty = (message: string, retry = false): ContextInspectorView => ({
    state: "empty",
    heading: t("chat.sessionDetails.context"),
    message,
    retry: retry ? { label: t("common.retry"), run: refresh } : undefined,
  });
  const view = computed((): ContextInspectorView => {
    const context = use();
    const snapshot = report.snapshot();
    if (!context) {
      return empty(t("chat.sidePanel.contextEmpty"));
    }
    if (!snapshot) {
      return empty(t("chat.sessionDetails.contextOffline"));
    }
    if (!snapshot.report && !snapshot.loading) {
      return empty(
        snapshot.blockedReason ??
          t(
            snapshot.offline
              ? "chat.sessionDetails.contextOffline"
              : snapshot.failed
                ? "chat.sessionDetails.contextError"
                : "chat.sessionDetails.contextUnavailable",
          ),
        snapshot.failed,
      );
    }
    const { used, limit, approximate, input, output } = context;
    const about = approximate ? "~" : "";
    const reserve = details()?.selectedSession?.contextBudgetStatus?.effectiveReserveTokens;
    const latest: LatestPart[] = [];
    if (input !== null) {
      latest.push({
        value: formatCompactTokenCount(input),
        label: t("chat.sessionDetails.contextInputShort"),
      });
    }
    if (output !== null) {
      latest.push({
        value: formatCompactTokenCount(output),
        label: t("chat.sessionDetails.contextOutputShort"),
      });
    }
    return {
      state: "ready",
      heading: t(
        context.fromLastPrompt
          ? "chat.composer.contextUsage.promptBudget"
          : "chat.composer.contextUsage.contextWindow",
      ),
      loading: loading(),
      refresh: {
        label: t("common.refresh"),
        disabled: !connected() || loading(),
        running: snapshot.loading,
      },
      used: about + formatCompactTokenCount(used),
      limit: formatCompactTokenCount(limit),
      exact: t("chat.sessionDetails.contextExactCount", {
        used: used.toLocaleString(),
        limit: limit.toLocaleString(),
      }),
      percent: `${about}${Math.min(100, Math.round((used / limit) * 1000) / 10)}%`,
      warning: context.warning,
      meter: {
        label: t("chat.sessionDetails.context"),
        value: Math.min(used, limit),
        max: limit,
        text: context.detail,
      },
      free: t("chat.sessionDetails.contextFreeShort", {
        tokens: about + formatCompactTokenCount(Math.max(0, limit - used)),
      }),
      reserve:
        reserve !== undefined && !approximate
          ? {
              text: t("chat.sessionDetails.contextReserveShort", {
                tokens: formatCompactTokenCount(reserve),
              }),
              title: t("chat.sessionDetails.contextReserve", {
                tokens: formatCompactTokenCount(reserve),
              }),
            }
          : undefined,
      latest:
        latest.length > 0
          ? { label: t("chat.composer.contextUsage.latestRun"), parts: latest }
          : null,
      highlighting: highlight() !== null,
      rows: rows(),
    };
  });

  return {
    view,
    compact,
    refresh,
    toggle: (id) => open.update((current) => (current === id ? null : id)),
    closeRow() {
      const closed = untracked(open);
      open.set(null);
      return closed;
    },
    point(id) {
      pointed = id;
      highlighting.cancel();
      if (id && untracked(highlight)) {
        highlight.set(id);
      } else {
        highlighting.schedule(id ? 60 : 140);
      }
    },
    showAll: () => all.set(true),
    search: (text) => query.set(text),
  };
}
