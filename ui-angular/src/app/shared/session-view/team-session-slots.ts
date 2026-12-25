import {
  childShowsParentWorking,
  summarizeSidebarSessionAttention,
  type SidebarRecentSession,
} from "@ui/components/app-sidebar-session-types.ts";

/**
 * Substitute for ui/src/components/solid/session-presentation.tsx. Only the summary is used
 * outside of the views in that file.
 */

/**
 * What a group of session rows needs from the user. Without `includeChildren` a row counts for
 * itself plus its subagent summary, because its children are listed below it.
 */
export function summarizeTeamSessionSlots(
  rows: readonly SidebarRecentSession[],
  includeChildren: boolean,
) {
  const attention = summarizeSidebarSessionAttention(
    rows.flatMap((row) =>
      includeChildren
        ? [row.attention]
        : [
            row.ownAttention ?? row.attention,
            ...(row.subagentSummary ? [row.subagentSummary.attention] : []),
          ],
    ),
  );
  let active = 0;
  let queued = 0;
  let unread = 0;
  let failed = false;
  for (const row of rows) {
    const children = includeChildren ? row : row.subagentSummary;
    const working = row.isRunVisuallyActive ?? row.hasActiveRun;
    active += Number(childShowsParentWorking(row)) + (children?.runningChildCount ?? 0);
    queued += Number(working && row.status === "queued") + (children?.queuedChildCount ?? 0);
    unread += Number(row.unread) + (children?.unreadChildCount ?? 0);
    failed ||= row.status === "failed" || row.status === "timeout";
  }
  return { attention, active, queued, unread, failed };
}

export type TeamSessionSlotsSummary = ReturnType<typeof summarizeTeamSessionSlots>;
