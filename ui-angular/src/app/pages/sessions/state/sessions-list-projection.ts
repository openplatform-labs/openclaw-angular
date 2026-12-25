import {
  normalizeLowercaseStringOrEmpty,
  normalizeOptionalString,
} from "@openclaw/normalization-core/string-coerce";
import { isSubagentSessionRow } from "@openclaw-src/shared/session-list-visibility.ts";
import type { AgentIdentityResult, GatewayAgentRow, GatewaySessionRow } from "@ui/api/types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { presenceViewerLabel } from "@ui/lib/presence-users.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionOwnerOption } from "@ui/lib/session-owner.ts";
import type { SessionArchivedFilter } from "@ui/lib/sessions/index.ts";
import {
  isPinnableUiSessionRow,
  resolveUiSessionNavigationParentKey,
} from "@ui/lib/sessions/session-key.ts";
import { SESSIONS_PAGE_DEFAULT_LIMIT } from "@ui/lib/sessions/session-requests.ts";
import { isSessionSnoozed } from "@ui/lib/sessions/session-snooze.ts";
import {
  groupSessionRows,
  SESSION_GROUP_MODES,
  UNGROUPED_ID,
  type SessionRowGroup,
  type SessionsGroupBy,
} from "@ui/lib/sessions/table-grouping.ts";

registerSessionMenuEnglish();
registerSessionOrganizationEnglish();
registerEnglishCatalog(registerCronEnglish);

export const PINNED_GROUP_ID = "\u0000pinned";

export type SessionListGroup = SessionRowGroup & { label?: string; collapsed?: true };

export type SessionListProjection = {
  groups: SessionListGroup[];
  subagents: ReadonlyMap<string, GatewaySessionRow[]>;
  rootKeys: string[];
};

export type VisibleSessionList = SessionListProjection & { hiddenCount: number };

export type SessionFilterValues = {
  activeMinutes: string;
  limit: string;
  includeGlobal: boolean;
  includeUnknown: boolean;
  deviceFilter: string | null;
  groupFilter: string | null;
  ownerFilter: string | null;
};

export type FilterOption<T extends string = string> = { value: T; label: string };

type ProjectionOptions = {
  groupBy: SessionsGroupBy;
  categoryCatalog: readonly string[];
  agents: readonly GatewayAgentRow[];
  agentIdentityById: Record<string, AgentIdentityResult>;
};

export const DEFAULT_SESSION_FILTERS: SessionFilterValues = {
  activeMinutes: "",
  limit: String(SESSIONS_PAGE_DEFAULT_LIMIT),
  includeGlobal: true,
  includeUnknown: false,
  deviceFilter: null,
  groupFilter: null,
  ownerFilter: null,
};

const GROUP_MODE_LABELS = {
  none: "sessionsView.groupByNone",
  category: "sessionsView.groupByCategory",
  person: "sessionsView.groupByPerson",
  channel: "sessionsView.groupByChannel",
  kind: "sessionsView.groupByKind",
  agent: "sessionsView.groupByAgent",
  date: "sessionsView.groupByDate",
} as const satisfies Record<SessionsGroupBy, string>;

function agentIdentity(
  identities: Record<string, AgentIdentityResult>,
  agentId: string,
): AgentIdentityResult | null {
  return Object.hasOwn(identities, agentId) ? (identities[agentId] ?? null) : null;
}

function labelAgentGroups(
  groups: SessionRowGroup[],
  options: Pick<ProjectionOptions, "agents" | "agentIdentityById">,
): SessionListGroup[] {
  const agents = new Map(options.agents.map((agent) => [agent.id, agent]));
  const named = groups.map((group) => {
    const agent = agents.get(group.id);
    const identity = agentIdentity(options.agentIdentityById, group.id);
    const name = normalizeAgentLabel(
      agent ?? { id: group.id },
      identity?.nameSource === "default" ? null : identity,
    );
    const emoji =
      normalizeOptionalString(agent?.identity?.emoji) ?? normalizeOptionalString(identity?.emoji);
    return { group, name, emoji };
  });
  const uses = new Map<string, number>();
  for (const { name } of named) {
    uses.set(name.toLowerCase(), (uses.get(name.toLowerCase()) ?? 0) + 1);
  }
  return named.map(({ group, name, emoji }) => {
    const qualified =
      name !== group.id && (uses.get(name.toLowerCase()) ?? 0) > 1 ? `${name} (${group.id})` : name;
    return { id: group.id, rows: group.rows, label: emoji ? `${emoji} ${qualified}` : qualified };
  });
}

/** Undefined for the single group of an ungrouped list, which shows no heading. */
export function sessionGroupLabel(
  group: SessionListGroup,
  groupBy: SessionsGroupBy,
): string | undefined {
  const { id } = group;
  if (id === PINNED_GROUP_ID) {
    return t("sessionsView.pinned");
  }
  if (groupBy === "none") {
    return undefined;
  }
  if (groupBy === "date") {
    const labels: Record<string, string> = {
      today: "sessionsView.dateToday",
      yesterday: "sessionsView.dateYesterday",
      week: "sessionsView.dateThisWeek",
      older: "sessionsView.dateOlder",
    };
    return t(labels[id] ?? "sessionsView.dateNoActivity");
  }
  if (id === UNGROUPED_ID) {
    return t("sessionsView.ungrouped");
  }
  if (groupBy === "person") {
    const actor = group.rows[0]?.owner?.actor;
    return actor?.identity?.type === "profile"
      ? presenceViewerLabel({ id: actor.identity.id, name: actor.label?.trim() || undefined })
      : actor?.label?.trim() || id;
  }
  return group.label ?? id;
}

/** Personal sidebar pins first, then the chosen column. A snoozed or archived pin does not count. */
export function sortSessionRows(
  rows: readonly GatewaySessionRow[],
  options: {
    column: "key" | "updated";
    direction: "asc" | "desc";
    pinRanks: ReadonlyMap<string, number>;
    now: number;
  },
): GatewaySessionRow[] {
  const { pinRanks, now } = options;
  const sign = options.direction === "asc" ? 1 : -1;
  const rank = (row: GatewaySessionRow) =>
    row.pinned ? (pinRanks.get(row.key) ?? pinRanks.size) : pinRanks.size;
  return rows
    .map((row) => {
      const pinned =
        pinRanks.has(row.key) &&
        !row.archived &&
        !isSessionSnoozed(row, now) &&
        isPinnableUiSessionRow(row);
      return (row.pinned === true) === pinned ? row : { ...row, pinned };
    })
    .toSorted((a, b) => {
      const pinned = rank(a) - rank(b);
      if (pinned !== 0) {
        return pinned;
      }
      return (
        sign *
        (options.column === "key"
          ? a.key.localeCompare(b.key)
          : (a.updatedAt ?? 0) - (b.updatedAt ?? 0))
      );
    });
}

/** Splits rows into groups of root sessions, with subagents listed under their root. */
export function projectSessionList(
  rows: readonly GatewaySessionRow[],
  options: ProjectionOptions,
): SessionListProjection {
  const roots: GatewaySessionRow[] = [];
  const subagentsByKey = new Map<string, GatewaySessionRow>();
  for (const row of rows) {
    if (isSubagentSessionRow(row.key, row)) {
      subagentsByKey.set(row.key, row);
    } else {
      roots.push(row);
    }
  }
  const rootKeys = new Set(roots.map((row) => row.key));
  const subagents = new Map<string, GatewaySessionRow[]>();
  for (const row of subagentsByKey.values()) {
    let root = resolveUiSessionNavigationParentKey(row);
    const seen = new Set([row.key]);
    while (root && subagentsByKey.has(root) && !seen.has(root)) {
      seen.add(root);
      root = resolveUiSessionNavigationParentKey(subagentsByKey.get(root));
    }
    if (!root || !rootKeys.has(root)) {
      continue;
    }
    const children = subagents.get(root);
    if (children) {
      children.push(row);
    } else {
      subagents.set(root, [row]);
    }
  }
  const pinned = roots.filter((row) => row.pinned === true);
  const rest = roots.filter((row) => row.pinned !== true);
  const mode = options.groupBy;
  const grouped: SessionListGroup[] =
    mode === "none"
      ? rest.length
        ? [{ id: UNGROUPED_ID, rows: rest }]
        : []
      : groupSessionRows({
          rows: rest,
          mode,
          knownCategories: mode === "category" ? options.categoryCatalog : undefined,
        });
  const labeled = mode === "agent" ? labelAgentGroups(grouped, options) : grouped;
  return {
    groups: [...(pinned.length ? [{ id: PINNED_GROUP_ID, rows: pinned }] : []), ...labeled],
    subagents,
    rootKeys: [...rootKeys],
  };
}

export function limitSessionList(
  projection: SessionListProjection,
  count: number,
  pinnedCollapsed: boolean,
): VisibleSessionList {
  let remaining = count;
  let collapsedCount = 0;
  const groups: SessionListGroup[] = [];
  for (const group of projection.groups) {
    if (pinnedCollapsed && group.id === PINNED_GROUP_ID) {
      collapsedCount = group.rows.length;
      groups.push({ ...group, rows: [], collapsed: true });
      continue;
    }
    if (remaining <= 0) {
      break;
    }
    const rows = group.rows.slice(0, remaining);
    remaining -= rows.length;
    groups.push(rows.length === group.rows.length ? group : { ...group, rows });
  }
  const rootKeys = groups.flatMap((group) => group.rows.map((row) => row.key));
  return {
    groups,
    subagents: projection.subagents,
    rootKeys,
    hiddenCount: projection.rootKeys.length - rootKeys.length - collapsedCount,
  };
}

export function countActiveSessionFilters(values: SessionFilterValues): number {
  return [
    values.activeMinutes.trim() !== "",
    values.limit.trim() !== DEFAULT_SESSION_FILTERS.limit,
    !values.includeGlobal,
    values.includeUnknown,
    values.deviceFilter !== null,
    values.groupFilter !== null,
    values.ownerFilter !== null,
  ].filter(Boolean).length;
}

export function isSessionListFiltered(values: SessionFilterValues, searchQuery: string): boolean {
  return (
    normalizeLowercaseStringOrEmpty(searchQuery).length > 0 || countActiveSessionFilters(values) > 0
  );
}

export function emptySessionListMessage(
  filtered: boolean,
  statusFilter: SessionArchivedFilter,
): string {
  if (filtered) {
    return t("sessionsView.noSessionsMatchFilters");
  }
  return t(
    statusFilter === "archived"
      ? "sessionsView.noArchivedSessions"
      : statusFilter === "active"
        ? "sessionsView.noActiveSessions"
        : "sessionsView.noSessions",
  );
}

export function sessionGroupFilterOptions(
  catalog: readonly string[],
  selected: string | null,
): FilterOption[] {
  const groups = selected && !catalog.includes(selected) ? [...catalog, selected] : catalog;
  return [
    { value: "", label: t("sessionsView.allGroups") },
    ...groups.map((group) => ({ value: group, label: group })),
  ];
}

export function sessionDeviceFilterOptions(
  options: readonly FilterOption[],
  selected: string | null,
): FilterOption[] {
  const devices = new Map(options.map(({ value, label }) => [value, label]));
  if (!devices.has("gateway")) {
    devices.set("gateway", t("sessionsView.gatewayDevice"));
  }
  devices.set("unassigned", t("sessionsView.noDevice"));
  if (selected && !devices.has(selected)) {
    devices.set(selected, selected);
  }
  return [
    { value: "", label: t("sessionsView.allDevices") },
    ...Array.from(devices, ([value, label]) => ({ value, label })),
  ];
}

export function sessionPersonFilterOptions(owners: readonly SessionOwnerOption[]): FilterOption[] {
  return [
    { value: "", label: t("sessionsView.allPeople") },
    ...owners.map((owner) => ({ value: owner.id, label: owner.label || owner.id })),
  ];
}

export function sessionGroupByOptions(personAvailable: boolean): FilterOption<SessionsGroupBy>[] {
  return SESSION_GROUP_MODES.filter((mode) => mode !== "person" || personAvailable).map((mode) => ({
    value: mode,
    label: t(GROUP_MODE_LABELS[mode]),
  }));
}
