import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { SESSION_MENU_OPEN_EVENT } from "@ui/components/session-progress-hovercard-target.ts";
import {
  clearNativeGatewayTestState,
  setNativeGatewayTestState,
} from "@ui/test-helpers/native-gateways.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  row,
  startSidebar,
  type SidebarHarness,
} from "../../../shell/sidebar/session-data/testing/sidebar-fixture";
import type { SocketHandlers } from "../../../core/runtime/testing/gateway-socket";
import { createGroupMenu } from "./group-menu";
import { createSessionMenuProps } from "./session-menu-props";
import { createSidebarMenus } from "./sidebar-session-menus";

afterEach(() => clearNativeGatewayTestState());

type Options = {
  handlers?: SocketHandlers;
  rows?: () => readonly GatewaySessionRow[];
  auth?: Parameters<typeof startSidebar>[0]["auth"];
};

const idle = (key: string, extra: Partial<GatewaySessionRow> = {}) =>
  row(key, { sharingRole: "owner", ...extra });

async function setup(options: Options = {}) {
  const { menus, port } = createSidebarMenus();
  const harness = await startSidebar({
    rows: options.rows ?? (() => [idle("one"), idle("two"), idle("three")]),
    handlers: {
      "sessions.patch": () => ({ ok: true }),
      "sessions.patchMany": () => ({ outcomes: [] }),
      "sessions.delete": () => ({ ok: true }),
      "sessions.create": () => ({ ok: true }),
      "sessions.groups.list": () => ({ groups: [{ name: "Work" }] }),
      "sessions.groups.create": () => ({ ok: true }),
      "sessions.groups.update": () => ({ ok: true }),
      "sessions.groups.rename": () => ({ ok: true }),
      "sessions.groups.delete": () => ({ ok: true }),
      ...options.handlers,
    },
    auth: options.auth,
    owner: { menus: port },
  });
  menus.bind(harness.sidebar.owner);
  const { props, group } = TestBed.runInInjectionContext(() => ({
    props: createSessionMenuProps(harness.sidebar, menus),
    group: createGroupMenu(harness.sidebar, menus),
  }));
  const trigger = harness.element.appendChild(document.createElement("button"));
  const session = (key: string) => shown(harness, key);
  const open = (key: string) => {
    menus.openSessionMenu(session(key), 10, 20, trigger);
    const value = props();
    if (!value) {
      throw new Error("The menu did not open");
    }
    return value;
  };
  return { ...harness, menus, port, props, group, trigger, session, open };
}

function shown({ sidebar }: SidebarHarness, key: string): SidebarRecentSession {
  const found = sidebar.owner.findSidebarMenuSessionByKey(`agent:main:${key}`);
  if (!found) {
    throw new Error(`No row ${key}`);
  }
  return found;
}

describe("the session menu of the sidebar", () => {
  it("fails before it knows the sidebar", async () => {
    const { session } = await setup();
    const { port } = createSidebarMenus();
    expect(() => port.openSessionMenu(session("one"), 0, 0, null)).toThrow("bind()");
  });

  it("opens for one session, announces it to the hover card and closes the other menus", async () => {
    const { menus, port, open, trigger, props, element } = await setup();
    const announced = vi.fn();
    element.addEventListener(SESSION_MENU_OPEN_EVENT, announced);
    menus.openSessionGroupMenu("Work", 5, 5, trigger);
    const first = open("one");
    expect(announced).toHaveBeenCalledOnce();
    expect(menus.group()).toBeNull();
    expect(first.session).toMatchObject({
      label: "one",
      target: { key: "agent:main:one" },
      sessionId: "one-id",
      archived: false,
      pinned: false,
    });
    expect(first.selectionCount).toBe(1);
    expect(first.archiveAllowed).toBe(true);
    expect(port.sessionMenu?.session.key).toBe("agent:main:one");

    const second = open("two");
    expect(second.anchor).not.toBe(first.anchor);
    first.onClose();
    expect(props()?.session.label).toBe("two");
    second.onClose();
    expect(props()).toBeNull();
    menus.openSessionGroupMenu("Work", 5, 5, trigger);
    expect(port.dismissTransientMenus()).toBe(true);
    expect(port.dismissTransientMenus()).toBe(false);
  });

  it("follows the row while it is open, but not to another session with its key", async () => {
    let rows = [idle("one")];
    const { open, props, emit, context } = await setup({ rows: () => rows });
    open("one");
    rows = [idle("one", { label: "Renamed", unread: true })];
    await emit("sessions.changed", { sessionKey: "agent:main:one", reason: "patch" });
    await context.sessions.refresh({ force: true });
    await vi.waitFor(() => expect(props()?.session.label).toBe("Renamed"));
    expect(props()?.session.unread).toBe(true);
    rows = [idle("one", { label: "Replacement", sessionId: "other-id" })];
    await context.sessions.refresh({ force: true });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(props()?.session).toMatchObject({ label: "one", sessionId: "one-id" });
  });

  it("acts on all selected rows, in the order on screen", async () => {
    const patches: unknown[] = [];
    const { open, session, sidebar, settle } = await setup({
      rows: () => [
        idle("one", { unread: true, category: "Work" }),
        idle("two", { unread: true, category: "Work" }),
        idle("three"),
      ],
      handlers: {
        "sessions.patchMany": (params) => {
          patches.push(params);
          return {
            outcomes: [
              { ok: true, key: "agent:main:one" },
              {
                ok: false,
                key: "agent:main:two",
                error: { code: "INVALID_REQUEST", message: "The session is busy" },
              },
            ],
          };
        },
      },
    });
    const { owner } = sidebar;
    const choose = () => {
      for (const key of ["two", "one"]) {
        const click = new MouseEvent("click", { altKey: true, cancelable: true });
        owner.handleSessionRowClick(click, session(key));
      }
      expect(owner.selectedSessionKeys.size).toBe(2);
    };
    choose();
    const batch = open("one");
    expect(batch.selectionCount).toBe(2);
    expect(batch.session).toMatchObject({ unread: true, category: "Work", icon: null });
    expect(batch.pluginActions).toEqual([]);
    expect(batch.work).toBeNull();
    batch.onClose();
    batch.onAction({ kind: "toggle-unread" });
    await vi.waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ patch: { unread: false } });
    expect(JSON.stringify(patches[0])).toMatch(/agent:main:one.*agent:main:two/u);
    // The part that failed is reported with the name of its session.
    await vi.waitFor(() =>
      expect(owner.sessionData.sessionMutationError).toBe("two: The session is busy"),
    );
    owner.clearSessionSelection();
    await settle();

    choose();
    expect(open("three").selectionCount).toBe(1);
    expect(owner.selectedSessionKeys.size).toBe(0);
  });

  it("reports what the user may not do", async () => {
    const { open } = await setup({ auth: { role: "operator", scopes: ["operator.read"] } });
    const { actionDisabledReasons } = open("one");
    for (const kind of ["toggle-archived", "delete", "rename", "assign-owner", "fork"] as const) {
      expect(actionDisabledReasons[kind], kind).toEqual(expect.any(String));
    }
  });

  it("runs an action of one session through the organizer", async () => {
    const patches: unknown[] = [];
    const { open } = await setup({
      handlers: {
        "sessions.patch": (params) => {
          patches.push(params);
          return { ok: true };
        },
      },
    });
    const menu = open("one");
    menu.onClose();
    menu.onAction({ kind: "toggle-unread" });
    await vi.waitFor(() =>
      expect(patches).toEqual([
        expect.objectContaining({ key: "agent:main:one", unread: true }),
      ]),
    );
  });

  it("creates a nested session once and then closes", async () => {
    const created = Promise.withResolvers<unknown>();
    const { open, props, socket } = await setup({
      handlers: { "sessions.create": () => created.promise },
    });
    open("one").nestedSession?.onCreate();
    await vi.waitFor(() => expect(socket.calls("sessions.create")).toHaveLength(1));
    await vi.waitFor(() => expect(props()?.nestedSession?.creating).toBe(true));
    props()?.nestedSession?.onCreate();
    created.resolve({ ok: true, key: "agent:main:child" });
    await vi.waitFor(() => expect(props()).toBeNull());
    expect(socket.calls("sessions.create")).toHaveLength(1);
  });
});

describe("the folder in the session menu of the sidebar", () => {
  const withWorktree = () => [
    idle("one", { worktree: { id: "wt-1", branch: "feature" } } as Partial<GatewaySessionRow>),
    idle("two"),
  ];
  const worktrees = () => ({ worktrees: [{ id: "wt-1", path: "/work/trees/demo" }] });

  it("is loaded for a gateway on this computer and dropped on close", async () => {
    setNativeGatewayTestState("local");
    const { open, props, menus } = await setup({
      rows: withWorktree,
      handlers: { "worktrees.list": worktrees },
    });
    expect(open("one").work).toBeNull();
    await vi.waitFor(() => expect(props()?.work).toEqual({ worktreePath: "/work/trees/demo" }));
    open("two");
    expect(menus.work()).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(menus.work()).toBeNull();
  });

  it("ignores an answer for a menu that has closed", async () => {
    setNativeGatewayTestState("local");
    const reply = Promise.withResolvers<unknown>();
    const { open, menus, socket } = await setup({
      rows: withWorktree,
      handlers: { "worktrees.list": () => reply.promise },
    });
    const menu = open("one");
    await vi.waitFor(() => expect(socket.calls("worktrees.list")).toHaveLength(1));
    menu.onClose();
    reply.resolve(worktrees());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(menus.work()).toBeNull();
  });

  it("is asked for again after the sidebar was away", async () => {
    setNativeGatewayTestState("local");
    const { open, menus, port, socket } = await setup({
      rows: withWorktree,
      handlers: { "worktrees.list": worktrees },
    });
    open("one");
    const { signal } = menus;
    port.disconnect();
    expect(signal.aborted).toBe(true);
    port.connect();
    expect(menus.signal.aborted).toBe(false);
    await vi.waitFor(() => expect(menus.work()).toEqual({ worktreePath: "/work/trees/demo" }));
    expect(socket.calls("worktrees.list")).toHaveLength(2);
  });
});

describe("the group menu of the sidebar", () => {
  it("offers the group operations and stays inside the window", async () => {
    const { menus, group, trigger } = await setup();
    menus.openSessionGroupMenu("Work", window.innerWidth, -50, trigger);
    const menu = group();
    expect(menu?.anchor).toMatchObject({ x: window.innerWidth - 232, y: 8 });
    expect(menu?.label).toContain("Work");
    expect(menu?.entries.map((entry) => entry.id)).toEqual([
      "group-defaults",
      "rename-group",
      "new-group",
      "separator",
      "archive-group",
      "delete-group",
    ]);
    menu?.close({ restoreFocus: true });
    expect(group()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("disables what the user may not do and ignores it", async () => {
    const { menus, group, trigger, socket } = await setup({
      auth: { role: "operator", scopes: ["operator.read"] },
    });
    menus.openSessionGroupMenu("Work", 5, 5, trigger);
    const menu = group();
    for (const entry of menu?.entries ?? []) {
      if (entry.kind !== "separator") {
        expect(entry).toMatchObject({ disabled: true, title: expect.any(String) });
      }
    }
    menu?.select("delete-group");
    expect(group()).toBe(menu);
    expect(socket.calls("sessions.groups.delete")).toHaveLength(0);
  });

  it("offers to load the groups again when they are not available", async () => {
    let fail = true;
    const { menus, group, trigger, socket, context } = await setup({
      handlers: {
        "sessions.groups.list": () => {
          if (fail) {
            throw new Error("Groups are not available");
          }
          return { groups: [{ name: "Work" }] };
        },
      },
    });
    await context.sessions.groupsLoad().catch(() => undefined);
    await vi.waitFor(() => expect(context.sessions.groupsStatus()).toBe("unavailable"));
    menus.openSessionGroupMenu("Work", 5, 5, trigger);
    const defaults = () => group()?.entries.find((entry) => entry.id === "group-defaults");
    await vi.waitFor(() =>
      expect(defaults()).toMatchObject({
        label: expect.stringContaining("Retry"),
        disabled: false,
      }),
    );
    const before = socket.calls("sessions.groups.list").length;
    fail = false;
    group()?.select("group-defaults");
    expect(group()).toBeNull();
    await vi.waitFor(() => expect(context.sessions.groupsStatus()).toBe("ready"));
    expect(socket.calls("sessions.groups.list").length).toBeGreaterThan(before);
  });
});
