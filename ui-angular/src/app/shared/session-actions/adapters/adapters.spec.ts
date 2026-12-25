import {
  computed,
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { sessionRow } from "../../../pages/chat/live-events/testing/live-chat-fixture";
import {
  createPaneDouble,
  SELF,
  type PaneDoubleInit,
} from "../../../pages/chat/session-features/testing/pane-double";
import {
  createSessionsFixture,
  openLoadedPage,
  sessionRow as pageRow,
  sessionsResult,
  shownKeys,
  useSessionsTestEnvironment,
} from "../../../pages/sessions/state/testing/sessions-fixture";
import { createSessionMenu, type SessionMenu } from "../menu/session-menu";
import type { SessionMenuEntry } from "../menu/session-menu.types";
import { rowsOf } from "../testing/menu-harness";
import { createChatSessionMenu, type ChatSessionMenuOptions } from "./chat-session-menu";
import { sessionsPageMenuProps } from "./sessions-page-menu";

useSessionsTestEnvironment();

const ids = (entries: readonly SessionMenuEntry[]) => entries.map(({ id }) => id);
const find = (menu: SessionMenu, id: string) =>
  rowsOf(menu.entries(), true).find((row) => row.id === id);

function present(menu: SessionMenu) {
  const surface = document.createElement("div");
  menu.opened({
    close: () => {
      menu.closed();
      return true;
    },
    focusFirst: () => {},
    overlay: { surface },
  });
  TestBed.tick();
}

describe("the row menu of the sessions page", () => {
  async function setup() {
    const patches: unknown[] = [];
    const fixture = createSessionsFixture({
      "sessions.list": () =>
        sessionsResult([pageRow("notes", { label: "Notes", sharingRole: "owner" })]),
      "sessions.patch": (params) => {
        patches.push(params);
        return { ok: true };
      },
    });
    const { store } = await openLoadedPage(fixture);
    const props = sessionsPageMenuProps(store);
    const row = store.result()?.sessions[0];
    if (!row) {
      throw new Error("The list is empty");
    }
    return { fixture, patches, props, row, store };
  }

  it("shows the state of the store and closes it", async () => {
    const { props, row, store } = await setup();
    expect(shownKeys(store)).toEqual(["agent:main:notes"]);
    expect(props()).toBeNull();
    store.openMenu(row, { x: 3, y: 4 });
    expect(props()).toMatchObject({
      anchor: { x: 3, y: 4 },
      nestedSession: null,
      selectionCount: 1,
      session: { label: "Notes", target: { key: "agent:main:notes" } },
      snoozeAllowed: false,
    });
    const first = props();
    first?.onClose();
    await Promise.resolve();
    expect(props()).toBeNull();
    store.openMenu(row, { x: 5, y: 6 });
    first?.onClose();
    await Promise.resolve();
    expect(props()?.anchor).toMatchObject({ x: 5, y: 6 });
  });

  it("runs its actions through the store and never snoozes", async () => {
    const { fixture, patches, props, row, store } = await setup();
    store.openMenu(row, { x: 3, y: 4 });
    const open = props()!;
    const injector = createEnvironmentInjector(
      [{ provide: APPLICATION_CONTEXT, useValue: fixture.context }],
      TestBed.inject(EnvironmentInjector),
    );
    onTestFinished(() => injector.destroy());
    const menu = runInInjectionContext(injector, () =>
      createSessionMenu(computed(() => props() ?? open)),
    );
    present(menu);
    expect(find(menu, "submenu:snooze")).toBeUndefined();
    menu.select("toggle-unread");
    await Promise.resolve();
    expect(props()).toBeNull();
    await vi.waitFor(() =>
      expect(patches).toEqual([
        expect.objectContaining({ key: "agent:main:notes", unread: true }),
      ]),
    );
    open.onAction({ kind: "snooze", snoozedUntil: Date.now() + 60_000 });
    open.onAction({ kind: "wake" });
    await Promise.resolve();
    expect(patches).toHaveLength(1);
  });
});

describe("the session menu of a chat", () => {
  async function setup(init: PaneDoubleInit = {}, options: Partial<ChatSessionMenuOptions> = {}) {
    const pane = createPaneDouble({
      rows: [sessionRow({ key: "agent:main:task", label: "Task", sharingRole: "owner" })],
      sessionKey: "agent:main:task",
      methods: ["sessions.patch", "sessions.create", "sessions.assignOwner"],
      ...init,
      handlers: { "users.list": () => ({ profiles: [] }), ...init.handlers },
      snapshot: { selfUser: SELF, ...init.snapshot },
    });
    await pane.listSessions();
    const run = vi.spyOn(pane.features.menu, "run");
    const injector = createEnvironmentInjector(
      [{ provide: APPLICATION_CONTEXT, useValue: pane.context }],
      TestBed.inject(EnvironmentInjector),
    );
    onTestFinished(() => injector.destroy());
    const anchor = { x: 0, y: 0 };
    const onClose = vi.fn();
    const menu = runInInjectionContext(injector, () =>
      createChatSessionMenu(pane.features.menu, {
        anchor: () => anchor,
        compact: () => false,
        onClose,
        ...options,
      }),
    );
    present(menu);
    return { pane, menu, run, onClose };
  }

  it("puts the rows of the header around those of the session", async () => {
    const select = vi.fn(() => true);
    const { menu } = await setup(
      {},
      { leading: () => [{ id: "session-details", label: "Details" }], select },
    );
    const rows = ids(menu.entries());
    expect(rows.slice(0, 3)).toEqual(["session-details", "submenu:view", "view-divider"]);
    expect(rows).toEqual(
      expect.arrayContaining(["rename", "submenu:open-in", "submenu:group", "toggle-archived"]),
    );
    expect(rows.slice(-2)).toEqual(["organization-divider", "submenu:advanced"]);
    menu.select("session-details");
    expect(select).toHaveBeenCalledExactlyOnceWith("session-details");
  });

  it("runs an action of the pane after it has closed", async () => {
    const { menu, onClose, run } = await setup();
    menu.select("toggle-unread");
    expect(run).toHaveBeenCalledExactlyOnceWith({ kind: "toggle-unread" });
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(run.mock.invocationCallOrder[0]!);
  });

  it("changes a view setting without closing", async () => {
    const { menu, onClose, pane } = await setup();
    const before = find(menu, "view:reasoning");
    expect(before).toMatchObject({ type: "checkbox", closeOnSelect: false });
    menu.select("view:reasoning");
    expect(find(menu, "view:reasoning")?.checked).toBe(!before?.checked);
    expect(pane.core.host.settings.chatShowThinking).toBe(!before?.checked);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("opens the terminal command only while it is available", async () => {
    const { menu, pane, run } = await setup();
    pane.disconnect();
    expect(find(menu, "continue-in-terminal")).toMatchObject({
      disabled: true,
      title: expect.any(String),
    });
    menu.select("continue-in-terminal");
    expect(run).not.toHaveBeenCalled();
    pane.reconnect();
    expect(find(menu, "continue-in-terminal")?.disabled).toBe(false);
    menu.select("continue-in-terminal");
    expect(run).toHaveBeenCalledExactlyOnceWith({ kind: "continue-in-terminal" });
  });

  it("shares the owners of the pane instead of loading its own", async () => {
    const { menu, pane } = await setup({
      handlers: {
        "users.list": () => ({
          profiles: [
            { id: "other", displayName: "Olive", emails: [], hasAvatar: false },
            { id: SELF.id, displayName: "Self", emails: [], hasAvatar: false },
          ],
        }),
      },
    });
    await vi.waitFor(() =>
      expect(
        rowsOf(find(menu, "submenu:assign-owner")?.children?.() ?? []).map(({ label }) => label),
      ).toEqual(["Me", "main", "Olive"]),
    );
    expect(pane.calls("users.list")).toHaveLength(1);
  });

  it("has more pages when it is compact", async () => {
    const { menu } = await setup(
      {},
      {
        compact: () => true,
        pages: { sharing: () => [{ id: "visibility:private", label: "Private" }] },
      },
    );
    expect(ids(menu.entries())).toContain("compact:open-view");
    menu.select("compact:open-view");
    expect(menu.page()).toBe("view");
    expect(ids(menu.entries()).slice(0, 3)).toEqual([
      "compact:back",
      "back-divider",
      "view:reasoning",
    ]);
    menu.select("compact:back");
    expect(menu.page()).toBe("root");
    menu.select("compact:open-sharing");
    expect(ids(menu.entries())).toEqual(["compact:back", "back-divider", "visibility:private"]);
  });

  it("disables everything without a session", async () => {
    const { menu, run } = await setup({ rows: [], sessionKey: "agent:main:unknown" });
    menu.select("toggle-unread");
    expect(find(menu, "rename")?.disabled).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });
});
