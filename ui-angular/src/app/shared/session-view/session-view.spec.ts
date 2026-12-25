import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { summarizeTeamSessionSlots } from "./team-session-slots";
import { mountedViewerSessionKeys, registerViewerFacepile } from "./viewer-facepile-registry";

// SAFETY: the summary reads only the fields below.
const row = (fields: Partial<SidebarRecentSession>) =>
  ({
    attention: { kind: "none" },
    hasActiveRun: false,
    unread: false,
    ...fields,
  }) as SidebarRecentSession;

it("counts the work of a row and of the children that are not listed below it", () => {
  const rows = [
    row({
      hasActiveRun: true,
      status: "running",
      runningChildCount: 5,
      subagentSummary: {
        attention: { kind: "none" },
        runningChildCount: 2,
        queuedChildCount: 1,
        unreadChildCount: 3,
      } as SidebarRecentSession["subagentSummary"],
    }),
    row({ status: "failed", unread: true }),
  ];
  expect(summarizeTeamSessionSlots(rows, false)).toMatchObject({
    queued: 1,
    unread: 4,
    failed: true,
  });
  expect(summarizeTeamSessionSlots([rows[0]!], true)).toMatchObject({ queued: 0, failed: false });
  expect(summarizeTeamSessionSlots([], true)).toEqual({
    attention: { kind: "none" },
    active: 0,
    queued: 0,
    unread: 0,
    failed: false,
  });
});

it("knows the sessions whose viewers show below an element", () => {
  const root = document.createElement("aside");
  const inside = root.appendChild(document.createElement("span"));
  const outside = document.createElement("span");
  let key = "a";
  const stops = [
    registerViewerFacepile(inside, () => key),
    registerViewerFacepile(outside, () => "b"),
  ];
  expect([...mountedViewerSessionKeys(root)]).toEqual(["a"]);
  key = "c";
  expect([...mountedViewerSessionKeys(root)]).toEqual(["c"]);
  const replace = registerViewerFacepile(inside, () => "d");
  stops.forEach((stop) => stop());
  expect([...mountedViewerSessionKeys(root)]).toEqual(["d"]);
  replace();
  expect([...mountedViewerSessionKeys(root)]).toEqual([]);
});
