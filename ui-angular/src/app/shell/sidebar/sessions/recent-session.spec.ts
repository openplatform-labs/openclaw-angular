import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { undoHeldArchive } from "@ui/components/session-archive-hold.ts";
import { SESSION_DRAG_MIME } from "@ui/lib/sessions/drag.ts";
import { createDataTransferStub } from "@ui/test-helpers/drag-data.ts";
import { row } from "../session-data/testing/sidebar-fixture";
import { press, startSessionList } from "./testing/session-list-fixture";

const three = () => [
  row("a", { updatedAt: 3_000 }),
  row("b", { updatedAt: 2_000 }),
  row("c", { updatedAt: 1_000 }),
];
const click = (init: MouseEventInit = {}) =>
  new MouseEvent("click", { bubbles: true, cancelable: true, ...init });

it("is a link to the session that a plain click opens in place", async () => {
  const onNavigate = vi.fn();
  const { link } = await startSessionList({ rows: three, inputs: { onNavigate } });
  expect(link("b")?.getAttribute("href")).toBe("/chat/main/b");
  const event = click();
  link("b")!.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(onNavigate).toHaveBeenCalledExactlyOnceWith(
    "chat",
    expect.objectContaining({ pathname: "/chat/main/b" }),
  );
  const withControl = click({ ctrlKey: true });
  link("a")!.addEventListener("click", (e) => expect(e.defaultPrevented).toBe(false));
  link("a")!.dispatchEvent(withControl);
  expect(onNavigate).toHaveBeenCalledTimes(1);
});

it("marks the open session", async () => {
  const { inputs, link, rowOf, settle } = await startSessionList({
    rows: three,
    inputs: { sessionKey: "agent:main:a" },
  });
  expect(link("a")?.getAttribute("aria-current")).toBe("page");
  expect(rowOf("a")?.classList).toContain("sidebar-recent-session--active");
  inputs.update((value) => ({ ...value, sessionKey: "agent:main:c" }));
  await settle();
  expect(link("a")?.hasAttribute("aria-current")).toBe(false);
  expect(link("c")?.getAttribute("aria-current")).toBe("page");
});

it("selects rows with Alt and a range with Shift", async () => {
  const { all, link, settle } = await startSessionList({ rows: three });
  const selected = () =>
    all(".sidebar-recent-session--selected").map((item) => item.dataset["sessionKey"]);
  link("a")!.dispatchEvent(click({ altKey: true }));
  await settle();
  expect(selected()).toEqual(["agent:main:a"]);
  link("c")!.dispatchEvent(click({ shiftKey: true }));
  await settle();
  expect(selected()).toHaveLength(3);
});

it("says what a session does in words, not only with an icon", async () => {
  const running = { hasActiveRun: true, status: "running" as const };
  const { link, rowOf } = await startSessionList({
    rows: () => [row("a", running), row("b", { ...running, unread: true }), row("c")],
  });
  const ring = (key: string) => rowOf(key)?.querySelector(".session-glyph__ring");
  expect(ring("a")?.closest('[role="img"]')?.getAttribute("aria-label")).toBeTruthy();
  expect(ring("c")).toBeNull();
  // The ring takes the place of the mark for unread sessions.
  const id = link("b")?.getAttribute("aria-describedby");
  expect(document.getElementById(id ?? "")?.textContent).toBe("Unread");
  expect(link("c")?.hasAttribute("aria-describedby")).toBe(false);
});

it("opens the menu with the right mouse button, the keyboard and its button", async () => {
  const { link, menus, rowOf, settle } = await startSessionList({ rows: three });
  const contextmenu = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX: 12,
    clientY: 34,
  });
  link("a")!.dispatchEvent(contextmenu);
  expect(contextmenu.defaultPrevented).toBe(true);
  expect(menus.openSessionMenu.mock.lastCall?.slice(1, 3)).toEqual([12, 34]);
  expect(menus.openSessionMenu.mock.lastCall?.[0].key).toBe("agent:main:a");
  await settle();
  expect(rowOf("a")?.classList).toContain("sidebar-recent-session--menu-open");
  const button = rowOf("a")!.querySelector<HTMLButtonElement>("[data-sidebar-session-menu]")!;
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(button.getAttribute("aria-label")).toBe("Open session menu: a");

  link("b")!.dispatchEvent(press("F10", { shiftKey: true }));
  expect(menus.openSessionMenu.mock.lastCall?.[0].key).toBe("agent:main:b");
  expect(menus.openSessionMenu.mock.lastCall?.[3]).toBe(link("b"));
  rowOf("c")!.querySelector<HTMLButtonElement>("[data-sidebar-session-menu]")!.click();
  expect(menus.openSessionMenu.mock.lastCall?.[0].key).toBe("agent:main:c");
});

it("archives at once, can undo it, and tells the Gateway when the time for that is over", async () => {
  const { rowOf, settle, socket } = await startSessionList({
    rows: three,
    handlers: {
      "sessions.patch": () => ({
        ok: true,
        key: "agent:main:a",
        entry: { ...row("a"), archived: true },
      }),
    },
  });
  const archive = async () => {
    const button = rowOf("a")!.querySelector<HTMLButtonElement>("[data-sidebar-session-archive]")!;
    expect(button.getAttribute("aria-label")).toBe("Archive session: a");
    button.click();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(rowOf("a")).toBeNull();
    });
    expect(socket.calls("sessions.patch")).toEqual([]);
  };
  await archive();
  undoHeldArchive("agent:main:a");
  await settle();
  expect(rowOf("a")).not.toBeNull();
  await archive();
  window.dispatchEvent(new Event("pagehide"));
  await vi.waitFor(() =>
    expect(socket.calls("sessions.patch")[0]?.params).toMatchObject({
      key: "agent:main:a",
      archived: true,
    }),
  );
});

it("disables what the Gateway or the permissions do not allow", async () => {
  const { rowOf } = await startSessionList({
    rows: three,
    handlers: { "sessions.patch": () => ({}) },
    auth: { role: "operator", scopes: ["operator.read"] },
  });
  const archive = rowOf("a")!.querySelector<HTMLButtonElement>("[data-sidebar-session-archive]")!;
  expect(archive.disabled).toBe(true);
  expect(archive.title).not.toBe("");
  expect(archive.title).not.toBe("Archive session");
});

it("pins for this user and shows it", async () => {
  const onUpdateSidebarEntries = vi.fn<(entries: string[]) => void>();
  const { find, inputs, rowOf, settle } = await startSessionList({
    rows: three,
    inputs: { sidebarEntries: [], onUpdateSidebarEntries },
  });
  onUpdateSidebarEntries.mockImplementation((sidebarEntries) =>
    inputs.update((value) => ({ ...value, sidebarEntries })),
  );
  rowOf("b")!.querySelector<HTMLButtonElement>("[data-sidebar-session-pin]")!.click();
  await settle();
  const pinned = find('[data-session-section="pinned"] [data-session-key="agent:main:b"]');
  expect(pinned?.classList).toContain("session-row-host--pinned");
  expect(pinned?.querySelector("[data-sidebar-session-pin]")?.getAttribute("aria-label")).toBe(
    "Unpin session",
  );
});

it("hands its session to a drag, and not while the name is edited", async () => {
  const { rowOf, settle, sidebar } = await startSessionList({
    rows: three,
    handlers: { "sessions.patch": () => ({}) },
  });
  const drag = (key: string) => {
    const dataTransfer = createDataTransferStub();
    const event = new Event("dragstart", { bubbles: true, cancelable: true });
    rowOf(key)!.dispatchEvent(Object.assign(event, { dataTransfer }));
    return { event, dataTransfer };
  };
  expect(rowOf("a")?.getAttribute("draggable")).toBe("true");
  const { dataTransfer } = drag("a");
  expect(dataTransfer.getData(SESSION_DRAG_MIME)).toContain("agent:main:a");
  expect(sidebar.owner.sessionOrganizer.draggingSessionKey).toBe("agent:main:a");
  await settle();
  expect(rowOf("a")?.classList).toContain("reorder-dragging");
  rowOf("a")!.dispatchEvent(new Event("dragend", { bubbles: true }));
  await settle();
  expect(sidebar.owner.sessionOrganizer.draggingSessionKey).toBeNull();

  rowOf("b")!
    .querySelector(".sidebar-recent-session__title-row")!
    .dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
  await settle();
  expect(drag("b").event.defaultPrevented).toBe(true);
});

it("shows the state of a session as classes, texts and badges", async () => {
  const sessions: GatewaySessionRow[] = [
    row("colored", { color: "blue" }),
    row("draft", { visibility: "draft" }),
    row("fork", { forkSource: { sessionKey: "agent:main:x" } } as Partial<GatewaySessionRow>),
    row("preview", { lastMessagePreview: "The last words" }),
  ];
  const { find, rowOf, settle, sidebar } = await startSessionList({ rows: () => sessions });
  expect(rowOf("colored")?.style.getPropertyValue("--session-color")).toBe(
    "var(--session-color-blue)",
  );
  expect(rowOf("draft")?.classList).toContain("session-row-host--draft");
  expect(rowOf("draft")?.querySelector(".session-row-draft-indicator")).not.toBeNull();
  sidebar.owner.sessionsShowPreview = true;
  sidebar.owner.invalidate();
  await settle();
  const subtitle = '[data-session-key="agent:main:preview"] .sidebar-recent-session__subtitle';
  await vi.waitFor(() => {
    TestBed.tick();
    expect(find(subtitle)?.textContent).toContain("The last words");
  });
  expect(rowOf("preview")?.classList).not.toContain("sidebar-recent-session--single-line");
});
