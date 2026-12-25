import type { GatewaySessionRow } from "@ui/api/types.ts";
import { createDataTransferStub } from "@ui/test-helpers/drag-data.ts";
import { row } from "../session-data/testing/sidebar-fixture";
import { startSessionList, type SessionListHarness } from "./testing/session-list-fixture";

const HANDLERS = {
  "sessions.groups.list": () => ({
    groups: [{ name: "Alpha" }, { name: "Beta" }],
    sectionOrder: ["category:Alpha", "category:Beta", "ungrouped"],
  }),
  "sessions.groups.put": (params: unknown) => {
    // SAFETY: the client sends the names and the order.
    const { names, sectionOrder } = params as { names: string[]; sectionOrder: string[] };
    return { groups: names.map((name, position) => ({ name, position })), sectionOrder };
  },
  "sessions.patch": () => ({
    ok: true,
    key: "agent:main:plain",
    entry: row("plain", { category: "Beta" }),
  }),
};
const rows = (): GatewaySessionRow[] => [
  row("a", { category: "Alpha", updatedAt: 3_000 }),
  row("b", { category: "Beta", updatedAt: 2_000 }),
  row("plain", { updatedAt: 1_000 }),
];
const start = (options: Parameters<typeof startSessionList>[0] = {}) =>
  startSessionList({ handlers: HANDLERS, rows, ...options });

const section = ({ find }: SessionListHarness, id: string) =>
  find(`[data-session-section="${id}"]`)!;
const header = (harness: SessionListHarness, id: string) =>
  section(harness, id).querySelector<HTMLElement>(".sidebar-recent-sessions__head")!;
const toggle = (harness: SessionListHarness, id: string) =>
  section(harness, id).querySelector<HTMLButtonElement>(".sidebar-session-group-toggle")!;

function drag(
  target: Element,
  type: string,
  dataTransfer: ReturnType<typeof createDataTransferStub>,
  clientY = 0,
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  target.dispatchEvent(Object.assign(event, { dataTransfer, clientY }));
  return event;
}

it("closes and opens with its heading, and keeps it", async () => {
  const harness = await start();
  expect(toggle(harness, "category:Alpha").getAttribute("aria-expanded")).toBe("true");
  toggle(harness, "category:Alpha").click();
  await harness.settle();
  expect(toggle(harness, "category:Alpha").getAttribute("aria-expanded")).toBe("false");
  expect(harness.shown()["category:Alpha"]).toEqual([]);
  expect(section(harness, "category:Alpha").classList).toContain(
    "sidebar-recent-sessions__group--collapsed",
  );
  toggle(harness, "category:Alpha").click();
  await harness.settle();
  expect(harness.shown()["category:Alpha"]).toEqual(["a"]);
});

it("shows for a closed section that a session in it needs attention", async () => {
  const harness = await start({
    rows: () => [
      row("a", { category: "Alpha", hasActiveRun: true, status: "running", unread: true }),
      row("plain", { status: "failed", unread: true }),
    ],
  });
  expect(section(harness, "ungrouped").querySelector(".sidebar-session-group-status")).toBeNull();
  toggle(harness, "ungrouped").click();
  await harness.settle();
  const status = section(harness, "ungrouped").querySelector<HTMLButtonElement>(
    ".sidebar-session-group-status",
  );
  expect(status?.querySelector(".sidebar-session-group-attention")).not.toBeNull();
  expect(toggle(harness, "ungrouped").getAttribute("aria-description")).toContain("attention");
  status!.click();
  await harness.settle();
  expect(harness.shown()["ungrouped"]).toEqual(["plain"]);
});

it("moves a section by its heading, but not by its buttons", async () => {
  const harness = await start();
  const transfer = createDataTransferStub();
  const alpha = header(harness, "category:Alpha");
  expect(alpha.getAttribute("draggable")).toBe("true");
  const button = alpha.querySelector<HTMLElement>(".sidebar-session-group-actions")!;
  button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  // The browser reports the heading, not the button, as the start.
  expect(drag(alpha, "dragstart", transfer).defaultPrevented).toBe(true);
  expect(harness.sidebar.owner.sessionOrganizer.draggingSidebarSection).toBeNull();

  toggle(harness, "category:Beta").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  drag(header(harness, "category:Beta"), "dragstart", transfer);
  expect(harness.sidebar.owner.sessionOrganizer.draggingSidebarSection).toBe("category:Beta");
  await harness.settle();
  expect(section(harness, "category:Beta").classList).toContain(
    "sidebar-recent-sessions__group--dragging",
  );
  drag(section(harness, "category:Alpha"), "drop", transfer, -1);
  await vi.waitFor(() =>
    expect(harness.socket.calls("sessions.groups.put").at(-1)?.params).toMatchObject({
      names: ["Beta", "Alpha"],
      sectionOrder: ["category:Beta", "category:Alpha", "ungrouped", "groups", "work"],
    }),
  );
  drag(header(harness, "category:Beta"), "dragend", transfer);
  expect(harness.sidebar.owner.sessionOrganizer.draggingSidebarSection).toBeNull();
});

it("takes a session that is dropped on it", async () => {
  const harness = await start();
  const transfer = createDataTransferStub();
  drag(harness.rowOf("plain")!, "dragstart", transfer);
  drag(section(harness, "category:Alpha"), "dragover", transfer);
  await harness.settle();
  expect(section(harness, "category:Alpha").classList).toContain(
    "sidebar-recent-sessions__group--session-drop",
  );
  drag(section(harness, "category:Alpha"), "dragleave", transfer);
  drag(section(harness, "category:Beta"), "dragover", transfer);
  drag(section(harness, "category:Beta"), "drop", transfer);
  await vi.waitFor(() =>
    expect(harness.socket.calls("sessions.patch").at(-1)?.params).toMatchObject({
      key: "agent:main:plain",
      category: "Beta",
    }),
  );
});

it("lets a reader move sessions for themselves but not change the groups", async () => {
  const harness = await start({ auth: { role: "operator", scopes: ["operator.read"] } });
  expect(header(harness, "category:Alpha").getAttribute("draggable")).toBe("false");
  expect(harness.rowOf("plain")?.getAttribute("draggable")).toBe("true");
  const transfer = createDataTransferStub();
  drag(header(harness, "category:Alpha"), "dragstart", transfer);
  expect(transfer.types).toEqual([]);
  drag(harness.rowOf("plain")!, "dragstart", transfer);
  expect(transfer.types).not.toEqual([]);
  drag(section(harness, "category:Alpha"), "dragover", transfer);
  drag(section(harness, "category:Alpha"), "drop", transfer);
  await harness.settle();
  expect(harness.socket.calls("sessions.patch")).toEqual([]);
  expect(harness.socket.calls("sessions.groups.put")).toEqual([]);
});

it("opens the menu of a group from its button and with the right mouse button", async () => {
  const harness = await start();
  const heading = header(harness, "category:Alpha");
  const button = heading.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
  expect(button.getAttribute("aria-label")).toBe("Group options for Alpha");
  button.click();
  await harness.settle();
  expect(harness.menus.openSessionGroupMenu.mock.lastCall?.[0]).toBe("Alpha");
  expect(harness.menus.openSessionGroupMenu.mock.lastCall?.[3]).toBe(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  const contextmenu = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX: 5,
    clientY: 6,
  });
  heading.dispatchEvent(contextmenu);
  expect(contextmenu.defaultPrevented).toBe(true);
  expect(harness.menus.openSessionGroupMenu.mock.lastCall).toEqual(["Alpha", 5, 6, null]);
});

it("starts a session in a group and opens the page with all sessions", async () => {
  const onNavigate = vi.fn();
  const onOpenNewSession = vi.fn();
  const harness = await start({
    handlers: { ...HANDLERS, "sessions.create": () => ({}) },
    inputs: { onNavigate, onOpenNewSession },
  });
  const link = header(harness, "category:Alpha").querySelector<HTMLAnchorElement>(
    "a.sidebar-new-session",
  )!;
  expect(link.getAttribute("aria-label")).toBe("New session in Alpha");
  link.click();
  expect(onOpenNewSession).toHaveBeenCalledOnce();
  expect(onOpenNewSession.mock.lastCall?.[1]).toMatchObject({ group: "Alpha" });
  header(harness, "category:Alpha")
    .querySelector<HTMLAnchorElement>("a.sidebar-session-group-open")!
    .click();
  expect(onNavigate.mock.lastCall?.[0]).toBe("sessions");
});
