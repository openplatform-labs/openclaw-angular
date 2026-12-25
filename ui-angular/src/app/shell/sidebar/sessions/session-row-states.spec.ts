import { ChangeDetectionStrategy, Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { restoreSnapshotSession } from "@ui/components/sidebar-snapshot-model.ts";
import { sidebarSession } from "../../../shared/session-view/testing/sidebar-session";
import type { SessionListHost } from "./session-list-host";
import { SessionTree } from "./session-tree";
import { startSessionList } from "./testing/session-list-fixture";

const KEY = "agent:main:thread";
const shownRow = signal<SidebarRecentSession>(sidebarSession({ key: KEY }));

@Component({
  selector: "test-one-row",
  imports: [SessionTree],
  template: `<app-session-tree [host]="host()" [session]="row()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OneRow {
  readonly host = input.required<SessionListHost>();
  protected readonly row = shownRow;
}

async function startRow(fields: Partial<SidebarRecentSession> = {}) {
  const session = sidebarSession({ key: KEY, sessionId: "thread-id", ...fields });
  shownRow.set(session);
  const harness = await startSessionList({
    view: OneRow,
    handlers: { "sessions.patch": () => ({}) },
  });
  return {
    ...harness,
    session,
    async change(next: Partial<SidebarRecentSession>) {
      shownRow.set({ ...session, ...next });
      await harness.settle();
    },
    ring: () => harness.find('.session-glyph__ring[role="img"]')?.getAttribute("aria-label"),
  };
}

it("keeps a session with only background processes idle", async () => {
  const { change, ring } = await startRow({ backgroundProcessCount: 1, icon: "book" });
  expect(ring()).toBeUndefined();
  await change({ hasActiveRun: true, isRunVisuallyActive: true });
  expect(ring()).toBe("Active run");
});

it("shows subagents that work in the ring at the start, not at the end", async () => {
  const { change, find, ring } = await startRow({
    icon: "book",
    unread: true,
    runningChildCount: 1,
  });
  expect(ring()).toBe("Subagents working");
  expect(find('.session-row-aside [aria-label="Subagents working"]')).toBeNull();
  expect(find('[aria-label="Unread"]')).toBeNull();
  expect(find(".sidebar-recent-session__link")?.getAttribute("aria-describedby")).toContain(
    "state",
  );
  await change({ hasActiveRun: true, isRunVisuallyActive: true, status: "running" });
  expect(ring()).toBe("Active run");
});

it("says what a session waits for", async () => {
  const { all, change, find, ring } = await startRow({
    icon: "book",
    unread: true,
    runningChildCount: 1,
    childSessionKeys: ["agent:main:child"],
    subagentSummary: { runningChildCount: 0, attention: { kind: "none" } },
  });
  expect(ring()).toBeUndefined();
  expect(all('[aria-label="Unread"]')).toHaveLength(1);
  await change({ yieldWaitReasons: ["children", "background-command"] });
  expect(ring()).toBe("Waiting for subagents");
  await change({ yieldWaitReasons: ["background-command"] });
  expect(ring()).toBe("Waiting for a background command");
  await change({ yieldWaitReasons: ["message"] });
  expect(ring()).toBeUndefined();
  expect(find('[aria-label="Waiting for a message"]')).not.toBeNull();
});

it("changes nothing in the document when a row says the same again", async () => {
  const { change, find, settle } = await startRow({
    label: "Research",
    icon: "book",
    unread: true,
  });
  await settle();
  const observer = new MutationObserver(() => undefined);
  observer.observe(find(".sidebar-session-tree") ?? document.body, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
  onTestFinished(() => observer.disconnect());
  await change({ updatedAt: 2 });
  expect(observer.takeRecords().map(({ target }) => target)).toEqual([]);
});

it("restores an archived session with the same button", async () => {
  const { change, find } = await startRow({ label: "Research" });
  const archive = find<HTMLButtonElement>("[data-sidebar-session-archive]");
  await change({ archived: true });
  expect(find("[data-sidebar-session-archive]")).toBe(archive);
  expect(archive?.getAttribute("aria-label")).toBe("Restore session: Research");
  expect(find<HTMLButtonElement>("[data-sidebar-session-pin]")?.disabled).toBe(true);
});

it("shows a saved row without letting anyone change it", async () => {
  const { find, menus, settle } = await startRow();
  shownRow.set(
    restoreSnapshotSession({
      key: KEY,
      label: "Saved session",
      pinned: false,
      isChild: false,
      children: [],
    }),
  );
  await settle();
  expect(find(".sidebar-recent-session__name")?.textContent?.trim()).toBe("Saved session");
  for (const name of ["pin", "archive"]) {
    expect(find<HTMLButtonElement>(`[data-sidebar-session-${name}]`)?.disabled).toBe(true);
  }
  find(".sidebar-recent-session__title-row")!.dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true, cancelable: true }),
  );
  await settle();
  expect(find(".sidebar-recent-session__rename-input")).toBeNull();
  expect(menus.openSessionMenu).not.toHaveBeenCalled();
});

it("offers to read child sessions again only where one could be hidden", async () => {
  const folded = "agent:main:subagent:research";
  const child = sidebarSession({ key: "agent:main:notes", label: "Notes", isChild: true });
  const { change, find, settle, sidebar } = await startRow({
    children: [child],
    childSessionKeys: [child.key],
    childLoadParentKeys: [KEY, folded],
  });
  const { owner } = sidebar;
  // The Gateway of this test does not have the row, so its errors would be dropped.
  vi.spyOn(owner.sessionData, "retireStaleChildSessions").mockImplementation(() => {});
  owner.sessionData.childSessionErrorsByParent = new Map([
    [KEY, "Could not load child chats"],
    [folded, "Could not load child chats"],
  ]);
  owner.invalidate();
  await settle();
  // Only rows of the list keep whether they are open.
  let open = false;
  vi.spyOn(owner, "isSessionChildrenExpanded").mockImplementation(() => open);
  const retry = (key: string) => find<HTMLButtonElement>(`[data-retry-child-sessions="${key}"]`);
  expect(retry(KEY)).toBeNull();
  const read = vi.spyOn(owner.sessionData, "retryChildSessions").mockImplementation(() => {});
  open = true;
  owner.invalidate();
  await settle();
  expect(find('[data-session-tree="agent:main:notes"]')).not.toBeNull();
  expect(retry(KEY)).not.toBeNull();
  retry(folded)!.click();
  expect(read).toHaveBeenCalledWith(folded);

  // Without a child there is nothing to open, so only a failed membership read counts.
  const alone = { children: [], childSessionKeys: [], childLoadParentKeys: [KEY] };
  open = false;
  owner.invalidate();
  await change(alone);
  expect(find("[data-child-session-error]")).toBeNull();
  await change({ ...alone, involvementParentKeys: [KEY] });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(find(`[data-child-session-error="${KEY}"]`)).not.toBeNull();
  });
});
