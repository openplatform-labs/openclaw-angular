/// <reference lib="es2024.object" />

import type { AgentsListResult, SessionsListResult } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import type { SessionCreatedActor } from "@ui/lib/session-owner.ts";
import type { SessionListSnapshot } from "@ui/lib/sessions/index.ts";
import { resolveSessionNavigationAgentId } from "@ui/lib/sessions/route-navigation.ts";
import {
  isUiGlobalScopeConfigured,
  normalizeAgentId,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import type {
  DashboardGalleryFilters,
  DashboardGalleryHandlers,
  DashboardsRouteData,
} from "@ui/pages/dashboards/gallery-filters.ts";
import { foldSearchCase } from "@openclaw-src/shared/search-case.ts";

export type DashboardRow = SessionsListResult["sessions"][number];

export type DashboardAuthor = {
  readonly id: string;
  readonly label: string;
  readonly avatar: SessionCreatedActor;
};
export type DashboardAuthorOption = DashboardAuthor & { readonly count: number };

export type DashboardGroup = {
  readonly key: string;
  readonly label?: string;
  /** Drawn before the label. */
  readonly author?: DashboardAuthor;
  readonly rows: DashboardRow[];
};

export type GalleryHandlers = Omit<DashboardGalleryHandlers, "onNavigate"> & {
  /** A promise is waited for: the browser history has its new entry only then. */
  readonly onNavigate?: (...target: Parameters<ApplicationContext["navigate"]>) => unknown;
};

export function dashboardsRouteData(
  context: ApplicationContext,
  snapshot: SessionListSnapshot,
): DashboardsRouteData {
  const { agentsList } = context.agents.state;
  const sessionConfig = { agentsList, hello: context.gateway.snapshot.hello };
  return {
    result: snapshot.result,
    error: snapshot.error,
    basePath: context.basePath,
    fallbackAgentId: resolveSessionNavigationAgentId(context),
    agents: agentsList?.agents ?? [],
    globalScope: isUiGlobalScopeConfigured(sessionConfig),
    mainKey: resolveUiConfiguredMainKey(sessionConfig),
  };
}

export function dashboardAuthor(
  row: DashboardRow,
  fallbackAgentId: string,
  agents: AgentsListResult["agents"],
): DashboardAuthor {
  const actor = row.createdActor ?? row.owner?.actor;
  const actorId = actor?.id?.trim();
  const id = actorId || row.agentId?.trim() || fallbackAgentId;
  const agent =
    !actorId || actor?.type === "agent"
      ? agents.find((entry) => normalizeAgentId(entry.id) === normalizeAgentId(id))
      : undefined;
  const label = actor?.label?.trim() || (agent ? normalizeAgentLabel(agent) : id);
  const avatar: SessionCreatedActor =
    actor && actorId ? actor : { type: "agent", id, label, identity: { type: "agent", id } };
  return { id, label, avatar };
}

/** The reader is "You". */
export function authorName(author: { id: string; label: string }, selfId?: string): string {
  return author.id === selfId ? t("dashboardsPage.you") : author.label;
}

export function dashboardAuthors(data: DashboardsRouteData): DashboardAuthorOption[] {
  const authors = new Map<string, DashboardAuthorOption>();
  for (const row of data.result?.sessions ?? []) {
    const author = dashboardAuthor(row, data.fallbackAgentId, data.agents);
    const known = authors.get(author.id);
    authors.set(author.id, known ? { ...known, count: known.count + 1 } : { ...author, count: 1 });
  }
  return [...authors.values()];
}

const fold = (text: string) => foldSearchCase(text.toLocaleLowerCase()).normalize("NFC");

export function visibleDashboardRows(
  data: DashboardsRouteData,
  filters: DashboardGalleryFilters,
): DashboardRow[] {
  const query = fold(filters.query.trim());
  const title = (row: DashboardRow) => resolveSessionDisplayName(row.key, row);
  return (data.result?.sessions ?? [])
    .filter((row) => {
      const author = dashboardAuthor(row, data.fallbackAgentId, data.agents);
      if (filters.ownerIds.length > 0 && !filters.ownerIds.includes(author.id)) {
        return false;
      }
      return (
        !query ||
        [title(row), author.label, row.lastMessagePreview, row.key].some((value) =>
          fold(value ?? "").includes(query),
        )
      );
    })
    .toSorted((left, right) =>
      filters.sort === "title"
        ? title(left).localeCompare(title(right))
        : (right.updatedAt ?? 0) - (left.updatedAt ?? 0),
    );
}

function startOfDay(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function dashboardGroups(
  data: DashboardsRouteData,
  rows: DashboardRow[],
  group: DashboardGalleryFilters["group"],
  selfId: string | undefined,
): DashboardGroup[] {
  if (group === "updated") {
    const today = startOfDay(Date.now());
    const week = today - 6 * 24 * 60 * 60 * 1000;
    const buckets = Object.groupBy(rows, (row) => {
      const updatedAt = row.updatedAt ?? 0;
      return updatedAt >= today ? "today" : updatedAt >= week ? "week" : "earlier";
    });
    const headings = [
      ["today", "dashboardsPage.groupToday"],
      ["week", "dashboardsPage.groupThisWeek"],
      ["earlier", "dashboardsPage.groupEarlier"],
    ] as const;
    return headings.flatMap(([key, label]) =>
      buckets[key] ? [{ key, label: t(label), rows: buckets[key] }] : [],
    );
  }
  if (group === "author") {
    const groups = new Map<string, DashboardGroup>();
    for (const row of rows) {
      const author = dashboardAuthor(row, data.fallbackAgentId, data.agents);
      const known = groups.get(author.id);
      if (known) {
        known.rows.push(row);
      } else {
        groups.set(author.id, {
          key: author.id,
          label: authorName(author, selfId),
          author,
          rows: [row],
        });
      }
    }
    return [...groups.values()];
  }
  return [{ key: "all", rows }];
}
