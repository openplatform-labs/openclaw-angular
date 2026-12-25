import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { createAgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { profileDirectory } from "@ui/lib/profile-directory.ts";
import { sessionMenuReasons } from "@ui/components/session-menu-access.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useSessionsTestEnvironment } from "../../../pages/sessions/state/testing/sessions-fixture";
import {
  createMenuFixture,
  entryOf,
  openMenu,
  ownerProfiles,
  rowsOf,
} from "../testing/menu-harness";
import type { SessionMenuEntry } from "./session-menu.types";

useSessionsTestEnvironment();

type OpenMenu = ReturnType<typeof openMenu>;

const labelsOf = (entries: readonly SessionMenuEntry[]) =>
  rowsOf(entries).map(({ label }) => label);
const people = (menu: OpenMenu) => labelsOf(menu.row("submenu:assign-owner")?.children?.() ?? []);
const waitForPeople = (menu: OpenMenu, labels: string[]) =>
  vi.waitFor(() => expect(people(menu)).toEqual(labels));
const alertOf = (menu: OpenMenu) =>
  (menu.row("submenu:assign-owner")?.children?.() ?? []).flatMap((entry) =>
    entry.kind === "message" && entry.role === "alert" ? [entry.label] : [],
  )[0];

function expectClosedFirst({ onAction, onClose }: OpenMenu) {
  expect(onClose).toHaveBeenCalledOnce();
  expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onAction.mock.invocationCallOrder[0]!);
}

describe("session menu", () => {
  it("follows a change of the locale", async () => {
    await i18n.setLocale("en");
    onTestFinished(() => i18n.setLocale("en"));
    const menu = openMenu();
    const english = menu.row("rename")?.label;
    await i18n.setLocale("de");
    const translated = i18n.t("sessionsView.renameSessionMenu");
    expect(translated).not.toBe(english);
    await vi.waitFor(() => expect(menu.row("rename")?.label).toBe(translated));
  });

  it("keeps the rows in the order of the original menu", () => {
    const menu = openMenu({
      cloudWorkerStopAllowed: true,
      nestedSession: { creating: false, onCreate: vi.fn() },
      pluginActions: [{ id: "review/open", label: "Open review" }],
      snoozeAllowed: true,
    });
    expect(menu.menu.entries().map(({ id }) => id)).toEqual([
      "toggle-pin",
      "rename",
      "toggle-unread",
      "copy-session-link",
      "submenu:open-in",
      "new-nested-session",
      "primary-divider",
      "submenu:assign-owner",
      "submenu:group",
      "submenu:snooze",
      "toggle-archived",
      "plugin:review/open",
      "advanced-divider",
      "stop-cloud-worker",
      "submenu:advanced",
    ]);
    expect(menu.menu.label()).toContain("Test session");
  });

  it.each([
    [{}, "toggle-archived", { kind: "toggle-archived" }],
    [{ cloudWorkerStopAllowed: true }, "stop-cloud-worker", { kind: "stop-cloud-worker" }],
    [
      { pluginActions: [{ id: "review/open", label: "Open review" }] },
      "plugin:review/open",
      { kind: "plugin", id: "review/open" },
    ],
  ] as const)("closes before it runs %j %s", (options, id, action) => {
    const menu = openMenu(options);
    expect(menu.select(id).defaultPrevented).toBe(true);
    expect(menu.onAction).toHaveBeenCalledExactlyOnceWith(action);
    expectClosedFirst(menu);
  });

  it("disables only denied actions, says why and ignores a click on them", () => {
    const menu = openMenu({
      actionDisabledReasons: {
        delete: "This action requires operator.admin access.",
        "toggle-pin": "This action requires operator.write access.",
      },
    });
    expect(menu.labelled("Pin session")).toMatchObject({
      disabled: true,
      title: "This action requires operator.write access.",
    });
    expect(menu.labelled("Delete…")).toMatchObject({
      disabled: true,
      title: "This action requires operator.admin access.",
    });
    expect(menu.labelled("Rename…").disabled).toBe(false);
    menu.menu.select("toggle-pin");
    menu.menu.select("delete");
    expect(menu.onAction).not.toHaveBeenCalled();
    expect(menu.onClose).not.toHaveBeenCalled();
  });

  it.each([false, true])("keeps pinning and grouping in the menu (compact=%s)", (compact) => {
    const menu = openMenu({
      compact,
      session: {
        target: { key: "agent:main:research" },
        pinnable: true,
        category: "Engineering",
      },
    });
    expect(menu.labels()).toContain("Pin session");
    expect(menu.labels()).toContain("Move to group");
  });

  it("clears the group search after compact Back and reentry", () => {
    const groups = Array.from({ length: 9 }, (_, index) => `Group ${index + 1}`);
    const menu = openMenu({ compact: true, groups });
    menu.select("compact:open-group");
    entryOf(menu.menu.entries(), "search").search.setQuery("zzz");
    expect(entryOf(menu.menu.entries(), "message").label).toBe("No groups match your search.");
    menu.select("compact:back");
    menu.select("compact:open-group");
    expect(entryOf(menu.menu.entries(), "search").search.query()).toBe("");
    expect(menu.labels()).toContain("Group 9");
  });

  it("moves between the pages of the compact menu without submenus", () => {
    const menu = openMenu({ compact: true, groups: ["Research"] });
    for (const view of ["copy", "open-in", "icon", "group"] as const) {
      const advanced = view === "copy" || view === "icon";
      if (advanced) {
        menu.select("compact:open-advanced");
      }
      expect(menu.row(`compact:open-${view}`)).toMatchObject({ page: true, closeOnSelect: false });
      menu.select(`compact:open-${view}`);
      expect(menu.menu.page()).toBe(view);
      expect(rowsOf(menu.menu.entries()).some((row) => row.children)).toBe(false);
      expect(menu.labels()[0]).toBe("Back");
      menu.select(advanced ? "compact:back-advanced" : "compact:back");
      if (advanced) {
        expect(menu.menu.page()).toBe("advanced");
        menu.select("compact:back");
      }
      expect(menu.menu.page()).toBe("root");
    }
    expect(menu.isOpen()).toBe(true);
    expect(menu.onAction).not.toHaveBeenCalled();
  });

  it("starts a reopened compact menu at its first page", () => {
    const menu = openMenu({ compact: true });
    menu.select("compact:open-advanced");
    menu.reopen();
    expect(menu.menu.page()).toBe("root");
  });

  it.each([
    [{ session: { isChild: true } }, "Move to top level"],
    [{ selectionCount: 3 }, "Mark 3 as unread"],
    [{ selectionCount: 2, session: { unread: true } }, "Mark 2 as read"],
    [{ selectionCount: 2, session: { archived: true } }, "Restore 2"],
  ] as const)("shows the action for %j", (options, label) => {
    const menu = openMenu(options);
    expect(menu.labels()).toContain(label);
    if ("selectionCount" in options) {
      expect(menu.labels()).not.toContain("Advanced");
      expect(menu.labels()).not.toContain("Open in");
      expect(menu.labels()).not.toContain("Pin session");
      expect(menu.menu.label()).toContain(String(options.selectionCount));
    }
  });

  it.each([
    { pluginActions: [{ id: "review/open", label: "Open review", disabled: true }] },
    {
      pluginActions: [{ id: "review/open", label: "Open review" }],
      actionDisabledReasons: { plugin: "Admin access required" },
    },
    { pluginActions: [{ id: "review/open", label: "Open review" }], selectionCount: 2 },
    { pluginActions: [] },
  ])("blocks unavailable plugin actions: %j", (options) => {
    const menu = openMenu(options);
    const plugin = menu.row("plugin:review/open");
    if (options.selectionCount === 2 || options.pluginActions.length === 0) {
      expect(plugin).toBeUndefined();
    } else {
      expect(plugin?.disabled).toBe(true);
    }
    menu.menu.select("plugin:review/open");
    expect(menu.onAction).not.toHaveBeenCalled();
  });

  it.each([
    [
      { archiveAllowed: false, session: { archived: true } },
      [
        ["Restore session", false],
        ["Delete…", false],
        ["Pin session", true],
      ],
    ],
    [
      { archiveAllowed: true, deleteAllowed: false },
      [
        ["Archive session", false],
        ["Delete…", true],
      ],
    ],
    [
      { selectionCount: 2, archiveAllowed: false, deleteAllowed: false },
      [
        ["Archive 2", false],
        ["Delete 2…", true],
      ],
    ],
  ] as const)("gates archive, delete and pin: %j", (options, disabled) => {
    const menu = openMenu(options);
    for (const [label, expected] of disabled) {
      expect(menu.labelled(label).disabled, label).toBe(expected);
    }
  });

  it("gates copy and navigation actions", () => {
    const menu = openMenu({
      session: { sessionId: null },
      navigationAllowed: false,
      copyMarkdownAllowed: false,
      splitAllowed: false,
    });
    expect(menu.labels()).not.toContain("Open in");
    for (const [id, label] of [
      ["copy-session-id", "Session ID"],
      ["copy-markdown", "Conversation as Markdown"],
    ] as const) {
      expect(menu.labelled(label).disabled).toBe(true);
      menu.menu.select(id);
    }
    for (const kind of [
      "copy-session-link",
      "copy-session-preview-link",
      "open-new-tab",
      "open-new-window",
      "split-right",
      "split-below",
    ]) {
      expect(menu.row(kind), kind).toBeUndefined();
    }
    expect(menu.onAction).not.toHaveBeenCalled();
  });

  it.each([
    [null, "New tab"],
    [{ worktreePath: "/work/trees/demo" }, "VS Code"],
  ])("opens the folder %j in an editor of this computer", (work, label) => {
    const menu = openMenu({ work });
    const entries = menu.submenu("open-in");
    expect(labelsOf(entries)).toContain(label);
    expect(entries.some((entry) => entry.kind === "heading")).toBe(work !== null);
    if (work) {
      menu.select("open-in:vscode");
      expect(menu.onAction).toHaveBeenCalledWith({
        kind: "open-in",
        editor: "vscode",
        path: work.worktreePath,
      });
    }
  });

  it("creates a nested session without closing and only once", () => {
    const onCreate = vi.fn();
    const menu = openMenu({ nestedSession: { creating: false, onCreate } });
    menu.select("new-nested-session");
    expect(onCreate).toHaveBeenCalledOnce();
    expect(menu.isOpen()).toBe(true);
    menu.set({ nestedSession: { creating: true, onCreate } });
    expect(menu.row("new-nested-session")?.disabled).toBe(true);
    menu.set({ nestedSession: { creating: false, disabledReason: "No access", onCreate } });
    expect(menu.row("new-nested-session")).toMatchObject({ disabled: true, title: "No access" });
    menu.menu.select("new-nested-session");
    expect(onCreate).toHaveBeenCalledOnce();
  });

  it("tells the owner of a close once, and not after the menu was opened elsewhere", () => {
    const menu = openMenu();
    menu.view.close();
    menu.menu.closed();
    expect(menu.onClose).toHaveBeenCalledOnce();
    menu.reopen();
    menu.set({ anchor: { x: 5, y: 5 } });
    menu.view.close();
    expect(menu.onClose).toHaveBeenCalledOnce();
  });

  it("offers a move only with a destination and names it after the state", () => {
    const menu = openMenu();
    expect(menu.row("move-session")).toBeUndefined();
    menu.set({ session: { placementAction: "dispatch" } });
    expect(menu.row("move-session")?.label).toBe("Move to cloud…");
    menu.select("move-session");
    expect(menu.onAction).toHaveBeenCalledWith({ kind: "move-session" });
  });

  it.each([false, true])("keeps lifecycle actions offline (batch=%s)", (batch) => {
    const fixture = createMenuFixture();
    fixture.allow({ methods: ["sessions.groups.create"] });
    fixture.emit({ phase: "reconnecting" });
    const session = {
      key: "agent:main:notes",
      sessionId: "notes-id",
      sharingRole: "owner" as const,
    };
    const readReasons = () =>
      sessionMenuReasons({
        snapshot: fixture.context.gateway.snapshot,
        session,
        batchRows: batch
          ? [session, { ...session, key: "agent:main:other", sessionId: "other-id" }]
          : null,
      });
    const menu = openMenu({
      fixture,
      session: { target: { key: session.key }, sessionId: session.sessionId },
      selectionCount: batch ? 2 : 1,
      actionDisabledReasons: readReasons(),
    });
    const names = batch ? ["Archive 2", "Delete 2…"] : ["Archive session", "Delete…"];
    names.forEach((name) => expect(menu.labelled(name).disabled, name).toBe(false));
    expect(readReasons()["new-group"]).toBeDefined();
    expect(readReasons()["toggle-pin"]).toBeUndefined();
    fixture.emit({ phase: "stopped", client: null });
    menu.set({ actionDisabledReasons: readReasons() });
    names.forEach((name) => expect(menu.labelled(name).disabled, name).toBe(true));
  });
});

describe("keys of the session menu", () => {
  const press = (target: Element, key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };

  it("names the key of each row", () => {
    const menu = openMenu();
    const keys = rowsOf(menu.menu.entries(), true)
      .filter(({ shortcut }) => shortcut)
      .map(({ id, shortcut }) => [id, shortcut]);
    expect(Object.fromEntries(keys)).toEqual({
      "toggle-pin": "p",
      rename: "r",
      "toggle-unread": "u",
      "copy-session-link": "c",
      "toggle-archived": "a",
      "submenu:icon": "i",
      fork: "f",
      delete: "d",
    });
  });

  it("forks and deletes with a key while Advanced is closed, until the menu closes", () => {
    const menu = openMenu();
    expect(press(menu.surface, "f").defaultPrevented).toBe(true);
    expect(menu.onAction).toHaveBeenLastCalledWith({ kind: "fork" });
    expectClosedFirst(menu);
    press(menu.surface, "d");
    expect(menu.onAction).toHaveBeenCalledOnce();
    menu.reopen();
    press(menu.surface, "d");
    expect(menu.onAction).toHaveBeenLastCalledWith({ kind: "delete" });
    menu.reopen();
    menu.destroy();
    press(menu.surface, "d");
    expect(menu.onAction).toHaveBeenCalledTimes(2);
  });

  it("leaves keys of disabled actions, of text fields and with a modifier alone", () => {
    const menu = openMenu({ archiveAllowed: false, deleteAllowed: false });
    const field = menu.surface.appendChild(document.createElement("input"));
    press(menu.surface, "d");
    press(menu.surface, "f", { metaKey: true });
    press(field, "f");
    expect(menu.onAction).not.toHaveBeenCalled();
  });
});

describe("groups in the session menu", () => {
  it.each([false, true])("selects and clears a group (returns=%s)", (returnsToGroups) => {
    const menu = openMenu({
      session: { category: "Research", categoryClearReturnsToGroups: returnsToGroups },
      groups: ["Research", "Projects"],
    });
    const entries = menu.submenu("group");
    expect(labelsOf(entries)).toContain(
      returnsToGroups ? "Move back to groups" : "Remove from group",
    );
    expect(entries.some((entry) => entry.kind === "search")).toBe(false);
    expect(menu.row("move-to-group:Research")).toMatchObject({ type: "radio", checked: true });
    for (const [id, action] of [
      ["move-to-group:Projects", { kind: "move-to-group", category: "Projects" }],
      ["move-to-group:", { kind: "move-to-group", category: null }],
      ["new-group", { kind: "new-group" }],
    ] as const) {
      menu.reopen();
      menu.select(id);
      expect(menu.onAction).toHaveBeenLastCalledWith(action);
    }
  });

  it("searches long lists and starts each opening unfiltered", () => {
    const groups = [
      "Research",
      "Releases",
      "Issues",
      "Pull requests",
      "PR reviews",
      "Automation",
      "Design",
      "Docs",
      "Mu\u0308nchen",
    ];
    const menu = openMenu({ session: { category: "Issues" }, groups });
    const read = () => menu.row("submenu:group")?.children?.() ?? [];
    const { search } = entryOf(menu.submenu("group"), "search");
    expect(search.label).toBe("Search groups");
    const type = (query: string) => {
      search.setQuery(query);
      return labelsOf(read());
    };
    expect(type("pr re")).toEqual(["PR reviews", "Remove from group", "New group"]);
    expect(type("zzz")).toEqual(["Remove from group", "New group"]);
    expect(entryOf(read(), "message").label).toBe("No groups match your search.");
    expect(type("mu\u0308nchen")).toContain("Mu\u0308nchen");
    type("m\u00fcnchen");
    menu.select(`move-to-group:${encodeURIComponent("Mu\u0308nchen")}`);
    expect(menu.onAction).toHaveBeenCalledWith({
      kind: "move-to-group",
      category: "Mu\u0308nchen",
    });

    menu.reopen();
    const reopened = menu.submenu("group");
    expect(entryOf(reopened, "search").search.query()).toBe("");
    expect(labelsOf(reopened)).toEqual([...groups, "Remove from group", "New group"]);
  });
});

describe("appearance in the session menu", () => {
  it("applies choices without closing and gives the picker its reasons", () => {
    const menu = openMenu({
      session: { icon: "🚀", color: "red" },
      actionDisabledReasons: { "set-color": "Write access required" },
    });
    const { picker } = entryOf(menu.submenu("icon"), "appearance");
    expect(picker.icon()).toBe("🚀");
    expect(picker.color()).toBe("red");
    expect(picker.iconDisabled()).toBe(false);
    expect(picker.colorDisabled()).toBe("Write access required");
    picker.change({ changed: "icon", icon: "🧜‍♀️", color: "red" });
    expect(menu.onAction).toHaveBeenCalledExactlyOnceWith({ kind: "set-icon", icon: "🧜‍♀️" });
    expect(menu.isOpen()).toBe(true);
    picker.change({ changed: "color", icon: "🚀", color: "blue" });
    picker.change({ changed: "reset", icon: null, color: null });
    expect(menu.onAction).toHaveBeenCalledOnce();
    menu.set({ actionDisabledReasons: {} });
    picker.change({ changed: "reset", icon: null, color: null });
    expect(menu.onAction).toHaveBeenLastCalledWith({ kind: "reset-appearance" });
  });

  it("starts a new picker each time and focuses it on its compact page", () => {
    const menu = openMenu({ compact: true });
    menu.select("compact:open-advanced");
    const before = menu.menu.parts.appearance.generation();
    const focusFirst = vi.fn();
    menu.menu.parts.appearance.attach({ focusFirst });
    menu.view.focusFirst.mockClear();
    menu.select("compact:open-icon");
    expect(menu.menu.parts.appearance.generation()).toBe(before + 1);
    TestBed.tick();
    expect(focusFirst).toHaveBeenCalledOnce();
    expect(menu.view.focusFirst).not.toHaveBeenCalled();
  });

  it("is not offered for several sessions", () => {
    expect(openMenu({ selectionCount: 2 }).row("submenu:icon")).toBeUndefined();
  });
});

describe("owners in the session menu", () => {
  it("keeps self, agents and the owner while people load, then retries a failure", async () => {
    const pending = Promise.withResolvers<ReturnType<typeof ownerProfiles>>();
    let answer: () => unknown = () => ownerProfiles("Ada");
    const fixture = createMenuFixture({ "users.list": () => answer() });
    await profileDirectory(fixture.context.gateway).load();
    answer = () => pending.promise;
    const menu = openMenu({
      fixture,
      currentOwner: {
        type: "human",
        id: "profile-old-bob",
        identity: { type: "profile", id: "profile-bob" },
        label: "Bob",
      },
    });
    const expectCurrentOwner = () => {
      expect(people(menu).slice(0, 3)).toEqual(["Me", "Research", "Bob"]);
      expect(menu.row("assign-owner:human:profile-bob")).toMatchObject({
        type: "radio",
        checked: true,
        disabled: true,
      });
    };
    await vi.waitFor(() => expect(people(menu)).toContain("Loading…"));
    expectCurrentOwner();
    pending.reject(new Error("Directory is temporarily unavailable."));
    await vi.waitFor(() =>
      expect(alertOf(menu)).toContain("Directory is temporarily unavailable."),
    );
    expectCurrentOwner();
    answer = () => ownerProfiles("Ada", "Bob", "Carol");
    menu.select("reload-owners");
    await waitForPeople(menu, ["Me", "Research", "Bob", "Carol"]);
    expect(alertOf(menu)).toBeUndefined();
    expect(fixture.calls("users.list")).toHaveLength(3);
    expect(menu.isOpen()).toBe(true);
  });

  it("retires a pending list on reconnect", async () => {
    const pending = Promise.withResolvers<ReturnType<typeof ownerProfiles>>();
    let answer: () => unknown = () => pending.promise;
    const fixture = createMenuFixture({ "users.list": () => answer() });
    const menu = openMenu({ fixture });
    await vi.waitFor(() => expect(fixture.calls("users.list")).toHaveLength(1));
    answer = () => ownerProfiles("Carol");
    fixture.emit({ phase: "reconnecting" });
    fixture.emit({ phase: "connected" });
    await waitForPeople(menu, ["Me", "Research", "Carol"]);
    pending.resolve(ownerProfiles("Bob"));
    await pending.promise;
    await Promise.resolve();
    expect(people(menu)).toEqual(["Me", "Research", "Carol"]);
  });

  it.each(["agent", "human"] as const)("recognizes the canonical %s", async (type) => {
    const currentOwner =
      type === "agent"
        ? { type, id: "research:one" }
        : {
            type,
            id: "profile-merged-colleague",
            identity: { type: "profile" as const, id: "research:one" },
          };
    const [selected, other, otherType] =
      type === "agent"
        ? (["Research", "Colleague", "human"] as const)
        : (["Colleague", "Research", "agent"] as const);
    const { profiles } = ownerProfiles("Colleague", "Zed", "Merged colleague");
    Object.assign(profiles[0]!, { id: "research:one" });
    Object.assign(profiles[1]!, { displayName: "  ", emails: ["zed@example.test"] });
    Object.assign(profiles[2]!, { mergedInto: "research:one" });
    const fixture = createMenuFixture({ "users.list": () => ({ profiles }) });
    const menu = openMenu({ fixture, currentOwner });
    await waitForPeople(menu, ["Me", "Research", "Colleague", "Person profile-"]);
    expect(menu.labelled(selected)).toMatchObject({ checked: true, disabled: true });
    expect(menu.labelled(other)).toMatchObject({ checked: false, disabled: false });
    expect(menu.labelled(other).owner).toMatchObject({ type: otherType, id: "research:one" });
    menu.select(menu.labelled(other).id);
    expect(menu.onAction).toHaveBeenCalledWith({
      kind: "assign-owner",
      owner: { type: otherType, id: "research:one" },
    });
    expectClosedFirst(menu);
  });

  it("does not load them for several sessions", () => {
    const menu = openMenu({ selectionCount: 2 });
    expect(menu.labels()).not.toContain("Assign to…");
    expect(menu.fixture.calls("users.list")).toHaveLength(0);
  });

  it.each([
    ["self only", ["Ada"], [], false],
    ["two offline people", ["Ada", "Bob"], [], true],
    ["one human and an agent", ["Ada"], ["research:one"], true],
    ["duplicate and merged profiles", ["Ada", "Ada", "Merged"], [], false],
    ["typed identity collision", ["Ada"], ["profile-ada"], true],
  ] as const)("gates assignment for %s", async (_name, names, agents, expected) => {
    const { profiles } = ownerProfiles(...names);
    for (const profile of profiles) {
      if (profile.displayName === "Merged") {
        profile.mergedInto = "profile-ada";
      }
    }
    const fixture = createMenuFixture(
      { "users.list": () => ({ profiles }) },
      agents.map((id) => ({ id, name: id })),
    );
    const menu = openMenu({ fixture });
    await vi.waitFor(() => {
      expect(fixture.calls("users.list")).toHaveLength(1);
      expect(rowsOf(menu.menu.entries(), true).map(({ label }) => label)).not.toContain(
        "Loading…",
      );
    });
    const assign = menu.row("submenu:assign-owner");
    expect(Boolean(assign && !assign.disabled)).toBe(expected);
  });

  it("keeps known people while refreshing and shares repeated loads", async () => {
    let answer: () => unknown = () => ownerProfiles("Ada", "Bob");
    const fixture = createMenuFixture({ "users.list": () => answer() }, []);
    const menu = openMenu({ fixture });
    await vi.waitFor(() => expect(menu.labels()).toContain("Assign to…"));
    const pending = Promise.withResolvers<ReturnType<typeof ownerProfiles>>();
    answer = () => pending.promise;
    menu.reopen();
    menu.reopen();
    expect(fixture.calls("users.list")).toHaveLength(2);
    expect(menu.labels()).toContain("Assign to…");
    pending.resolve(ownerProfiles("Ada"));
    await vi.waitFor(() => expect(menu.labelled("Assign to…").disabled).toBe(true));
    menu.reopen();
    expect(menu.labels()).not.toContain("Assign to…");
  });

  it("retries a failed first list without offering anyone", async () => {
    let answer: () => unknown = () => Promise.reject(new Error("Directory offline"));
    const fixture = createMenuFixture({ "users.list": () => answer() }, []);
    const menu = openMenu({ fixture });
    await vi.waitFor(() => expect(menu.labelled("Assign to…").disabled).toBe(false));
    expect(alertOf(menu)).toContain("Directory offline");
    expect(people(menu)).toEqual(["Retry"]);
    answer = () => ownerProfiles("Ada", "Bob");
    menu.select("reload-owners");
    await waitForPeople(menu, ["Me", "Bob"]);
  });

  it("finds a name typed in another Unicode form", async () => {
    const fixture = createMenuFixture({
      "users.list": () => ownerProfiles("Jose\u0301", "Zoë"),
    });
    const menu = openMenu({ fixture });
    await waitForPeople(menu, ["Me", "Research", "Jose\u0301", "Zoë"]);
    const { search } = entryOf(menu.submenu("assign-owner"), "search");
    for (const [query, labels] of Object.entries({
      José: ["Jose\u0301"],
      "Zoe\u0308": ["Zoë"],
      x: [],
    })) {
      search.setQuery(query);
      expect(people(menu), query).toEqual(labels);
    }
    expect(
      entryOf(menu.row("submenu:assign-owner")!.children!(), "message").label,
    ).toBe("No people or agents match your search.");
  });

  it("keeps a search while people load, until the connection changes", async () => {
    const pending = Promise.withResolvers<ReturnType<typeof ownerProfiles>>();
    let answer: () => unknown = () => pending.promise;
    const fixture = createMenuFixture({ "users.list": () => answer() });
    const menu = openMenu({ fixture });
    const read = () => entryOf(menu.submenu("assign-owner"), "search").search;
    read().setQuery("Carol");
    pending.resolve(ownerProfiles("Ada", "Bob", "Carol"));
    await waitForPeople(menu, ["Carol"]);
    expect(read().query()).toBe("Carol");
    answer = () => ownerProfiles("Ada", "Bob", "Carol");
    fixture.emit({ phase: "reconnecting" });
    fixture.emit({ phase: "connected" });
    await waitForPeople(menu, ["Me", "Research", "Bob", "Carol"]);
    expect(read().query()).toBe("");
  });

  it("takes the new name of an agent without clearing the search", async () => {
    const fixture = createMenuFixture({
      "agent.identity.get": () => ({
        agentId: "research:one",
        name: "Research Assistant",
        nameSource: "config",
        avatar: "",
      }),
    });
    const agentIdentity = createAgentIdentityCapability(fixture.context.gateway);
    Object.assign(fixture.context, { agentIdentity });
    const menu = openMenu({ fixture });
    await waitForPeople(menu, ["Me", "Research"]);
    const { search } = entryOf(menu.submenu("assign-owner"), "search");
    search.setQuery("Assistant");
    expect(people(menu)).toEqual([]);
    await agentIdentity.ensure(["research:one"]);
    await waitForPeople(menu, ["Research Assistant"]);
    expect(search.query()).toBe("Assistant");
  });
});

describe("snooze in the session menu", () => {
  afterEach(() => vi.useRealTimers());

  it("takes another time from the form, also after compact Back and reentry", () => {
    const menu = openMenu({ compact: true, snoozeAllowed: true });
    menu.select("compact:open-snooze");
    menu.select("compact:back");
    menu.select("compact:open-snooze");
    menu.select("snooze-custom");
    const { picker } = entryOf(menu.menu.entries(), "custom-snooze");
    expect(picker.open()).toBe(true);
    expect(picker.value() > picker.min()).toBe(true);
    picker.setValue("2001-01-01T09:00");
    expect(picker.submit()).toBe(false);
    expect(picker.error()).toBe("Choose a date and time in the future.");
    picker.setValue("2099-01-01T09:00");
    expect(picker.error()).toBeUndefined();
    expect(picker.submit()).toBe(true);
    expect(menu.onAction).toHaveBeenCalledExactlyOnceWith({
      kind: "snooze",
      snoozedUntil: new Date(2099, 0, 1, 9).getTime(),
      rememberCustom: true,
    });
    expectClosedFirst(menu);
    expect(picker.open()).toBe(false);
  });

  it("uses Escape for the form first and closes it with the menu", () => {
    const menu = openMenu({ snoozeAllowed: true });
    menu.submenu("snooze");
    menu.select("snooze-custom");
    const { customSnooze } = menu.menu.parts;
    const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    expect(menu.menu.escape(escape)).toBe(true);
    expect(escape.defaultPrevented).toBe(true);
    expect(customSnooze.open()).toBe(false);
    expect(menu.isOpen()).toBe(true);
    expect(menu.menu.escape(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
    menu.select("snooze-custom");
    menu.view.close();
    expect(customSnooze.open()).toBe(false);
  });

  it.each([false, true])("counts the times from the opening (compact=%s)", (compact) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 29, 9));
    const menu = openMenu({
      snoozeAllowed: true,
      compact,
      session: { isChild: true, pinnable: false },
    });
    const open = () => {
      if (compact) {
        menu.select("compact:open-snooze");
        return menu.labels();
      }
      return labelsOf(menu.submenu("snooze"));
    };
    expect(open()).toContain("Choose another time");
    menu.select(menu.labelled("This evening · 6:00 PM").id);
    expect(menu.onAction).toHaveBeenCalledWith({
      kind: "snooze",
      snoozedUntil: new Date(2026, 8, 29, 18).getTime(),
    });
    vi.setSystemTime(new Date(2026, 8, 29, 11));
    menu.reopen();
    expect(open()).toContain("In 1 hour · 12:00 PM");
  });

  it("wakes a sleeping session and treats an expired snooze as awake", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const now = new Date(2026, 8, 29, 9).getTime();
    vi.setSystemTime(now);
    const menu = openMenu({
      snoozeAllowed: true,
      session: { isChild: true, pinnable: false, snoozedUntil: now + 3_600_000 },
    });
    expect(menu.labels()).toContain("Wake session · 10:00 AM");
    expect(menu.labels()).not.toContain("Snooze");
    menu.select("wake");
    expect(menu.onAction).toHaveBeenCalledWith({ kind: "wake" });
    menu.set({ session: { snoozedUntil: now } });
    expect(menu.labels()).toContain("Snooze");
    expect(menu.row("wake")).toBeUndefined();
  });

  it.each([{ archived: true }, { archived: true, isChild: true }])(
    "does not offer it for %j",
    (session) => {
      const menu = openMenu({ snoozeAllowed: true, session });
      expect(menu.labels()).not.toContain("Snooze");
      expect(menu.row("wake")).toBeUndefined();
    },
  );
});
