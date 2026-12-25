import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";

/** Test and gallery support only: a quiet session of the sidebar with the given fields. */
export function sidebarSession(fields: Partial<SidebarRecentSession> = {}): SidebarRecentSession {
  const label = fields.label ?? "Research";
  return {
    key: "agent:main:thread",
    label,
    renameValue: label,
    hasActiveRun: false,
    modelSelectionLocked: false,
    pinned: false,
    pinnable: true,
    cloudWorkerStopAction: null,
    hasAutomation: false,
    unread: false,
    attention: { kind: "none" },
    isChild: false,
    loadingChildren: false,
    childSessionKeys: [],
    runningChildCount: 0,
    children: [],
    ...fields,
  };
}
