import type { SessionUsageQuery } from "@ui/lib/sessions/usage.ts";

/**
 * The part of a result that is needed. Each ignores the query fields that cannot change it:
 * "roster" the selected sessions, "calendar" the days and paging, "filterOptions" the text
 * query and paging.
 */
export type UsageProjection = "all" | "roster" | "calendar" | "filterOptions";

export function matchesUsageQuery(
  query: SessionUsageQuery,
  current: SessionUsageQuery,
  projection: UsageProjection = "all",
): boolean {
  return (
    query.startDate === current.startDate &&
    query.endDate === current.endDate &&
    query.scope === current.scope &&
    query.timeZone === current.timeZone &&
    query.agentId === current.agentId &&
    query.creatorKey === current.creatorKey &&
    (projection === "filterOptions" || query.query === current.query) &&
    (projection === "calendar" || sameList(query.selectedDays, current.selectedDays)) &&
    (projection === "roster" || sameList(query.selectedSessions, current.selectedSessions)) &&
    (projection === "calendar" ||
      projection === "filterOptions" ||
      (query.offset === current.offset &&
        query.sort === current.sort &&
        query.sortDirection === current.sortDirection))
  );
}

function sameList(left: readonly string[] | undefined, right: readonly string[] | undefined) {
  return JSON.stringify(left) === JSON.stringify(right);
}
