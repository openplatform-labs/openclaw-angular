import { Component, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { DIALOG_REF } from "../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { SESSION_ID, SESSION_KEY, sessionRow } from "../live-events/testing/live-chat-fixture";
import { SESSION_METHODS } from "../run-engine/testing/chat-run-host";
import { MoveToProject, provideMoveToProjectDialog } from "./substitutes/move-to-project-dialog";
import { createPaneDouble, SELF, type PaneDoubleInit } from "./testing/pane-double";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const METHODS = ["sessions.patch", "sessions.create", "sessions.assignOwner"];
const row = (patch: Partial<GatewaySessionRow> = {}) =>
  sessionRow({ key: "agent:main:task", label: "Task", sharingRole: "owner", ...patch });

async function start(init: PaneDoubleInit = {}) {
  const pane = createPaneDouble({
    rows: [row()],
    sessionKey: "agent:main:task",
    methods: METHODS,
    ...init,
    snapshot: { selfUser: SELF, ...init.snapshot },
    handlers: { "users.list": () => ({ profiles: [] }), ...init.handlers },
  });
  await pane.listSessions();
  return pane;
}
type Pane = Awaited<ReturnType<typeof start>>;
const current = (pane: Pane) => {
  const session = pane.features.header()?.session;
  if (!session) {
    throw new Error("no session");
  }
  return session;
};
const readOnly = () => ({
  hello: gatewayHello([...SESSION_METHODS, ...METHODS], ["operator.read"]),
});

describe("rename", () => {
  it("saves a changed title once", async () => {
    const pane = await start({
      handlers: { "sessions.patch": () => ({ ok: true, key: "agent:main:task", entry: {} }) },
    });
    const { actions } = pane.features;
    actions.beginRename(current(pane));
    expect(pane.features.header()).toMatchObject({ editing: true, renameValue: "Task" });
    actions.commitRename();
    expect(pane.calls("sessions.patch")).toHaveLength(0);
    expect(pane.features.header()?.editing).toBe(false);

    actions.beginRename(current(pane));
    actions.setRenameValue("New title");
    actions.commitRename();
    actions.commitRename();
    await vi.waitFor(() => expect(pane.calls("sessions.patch")).toHaveLength(1));
    expect(pane.calls("sessions.patch")[0]?.[1]).toMatchObject({
      key: "agent:main:task",
      label: "New title",
    });
  });

  it("reports a refused title", async () => {
    const pane = await start({
      handlers: {
        "sessions.patch": () => {
          throw new Error("label taken");
        },
      },
    });
    pane.features.actions.beginRename(current(pane));
    pane.features.actions.setRenameValue("New title");
    pane.features.actions.commitRename();
    await vi.waitFor(() =>
      expect(pane.errors).toEqual([{ message: "label taken", expected: false }]),
    );
    expect(pane.features.header()?.session?.label).toBe("Task");
  });

  it("does not start without the permission", async () => {
    const pane = await start({ snapshot: readOnly() });
    pane.features.actions.beginRename(current(pane));
    expect(pane.features.actions.renaming()).toBeNull();
    expect(pane.errors).toEqual([{ message: expect.any(String), expected: true }]);
    expect(pane.features.header()?.renameDisabledReason).toBeTruthy();
  });

  it("ends when the pane is hidden, or when the account or permission changes", async () => {
    const pane = await start();
    const { actions } = pane.features;
    const begin = () => {
      actions.beginRename(current(pane));
      expect(actions.renaming()).not.toBeNull();
    };
    begin();
    pane.features.presentedChanged(false);
    expect(actions.renaming()).toBeNull();
    begin();
    pane.disconnect();
    expect(actions.renaming()).not.toBeNull();
    pane.reconnect(readOnly());
    expect(actions.renaming()).toBeNull();
  });
});

describe("the session menu", () => {
  it("says why an action is blocked", async () => {
    const pane = await start();
    const reasons = () => pane.features.menu.model()?.blockReasons ?? {};
    expect(reasons()).not.toHaveProperty("rename", expect.any(String));
    expect(reasons()).not.toHaveProperty("assign-owner");
    expect(reasons()).not.toHaveProperty("continue-in-terminal");
    expect(pane.features.menu.model()?.archiveAllowed).toBe(true);

    pane.reconnect(readOnly());
    expect(reasons()).toMatchObject({
      rename: expect.any(String),
      "assign-owner": expect.any(String),
    });
    expect(pane.features.menu.model()?.archiveAllowed).toBe(false);
    pane.disconnect();
    expect(reasons()).toHaveProperty("continue-in-terminal");
  });

  it("pins the session in the sidebar", async () => {
    const pane = await start();
    expect(pane.features.menu.model()?.session).toMatchObject({ pinned: false, pinnable: true });
    await pane.features.menu.run({ kind: "toggle-pin" });
    expect(pane.features.menu.model()?.session.pinned).toBe(true);
    await pane.features.menu.run({ kind: "toggle-pin" });
    expect(pane.navigation.snapshot.sidebarEntries).toEqual([]);
  });

  it("changes the view settings, but not during onboarding", async () => {
    const pane = await start();
    const option = (id: string) => pane.features.menu.viewOptions().find((item) => item.id === id);
    expect(option("tool-calls")).toMatchObject({ checked: true, disabledReason: undefined });
    option("tool-calls")?.toggle();
    expect(option("tool-calls")?.checked).toBe(false);
    pane.inputs.onboarding.set(true);
    expect(option("tool-calls")).toMatchObject({ checked: true });
    expect(option("tool-calls")?.disabledReason).toBeTruthy();
    option("commentary")?.toggle();
    expect(pane.host.settings.chatPersistCommentary).toBe(true);
  });

  it("does not ask for projects when the session cannot move to one", async () => {
    const pane = await start({ methods: [...METHODS, "projects.list"] });
    TestBed.tick();
    expect(pane.calls("projects.list")).toHaveLength(0);
    expect(pane.features.menu.model()?.extraActions).toEqual([]);
  });

  it("offers the move to a project", async () => {
    const pane = await start({
      methods: [...METHODS, "projects.list", "projects.moveSession"],
      handlers: {
        "projects.list": () => ({ projects: [{ id: "garden", name: "Garden", source: "user" }] }),
      },
    });
    await vi.waitFor(() =>
      expect(pane.features.menu.model()?.extraActions).toMatchObject([{ id: "move-to-project" }]),
    );
    expect(pane.calls("projects.list")).toHaveLength(1);
  });

  it("offers the people and agents of the gateway as owners", async () => {
    const pane = await start({
      handlers: {
        "users.list": () => ({
          profiles: [
            { id: "other", displayName: "Olive", emails: [], hasAvatar: false },
            { id: "old", displayName: "Old", mergedInto: "other", emails: [], hasAvatar: false },
            { id: SELF.id, displayName: "Self", emails: [], hasAvatar: false },
          ],
        }),
      },
    });
    const { owners } = pane.features;
    expect(owners.choices()).toBeUndefined();
    expect(pane.calls("users.list")).toHaveLength(0);
    owners.load();
    await vi.waitFor(() =>
      expect(owners.choices()?.owners.filter(({ type }) => type === "human")).toMatchObject([
        { id: SELF.id },
        { id: "other", label: "Olive" },
      ]),
    );
    expect(owners.choices()).toMatchObject({ loading: false, error: null });
  });

  it("deletes the session only after the user confirms", async () => {
    TestBed.configureTestingModule({ providers: [provideUiDialogs()] });
    const pane = await start({
      methods: [...METHODS, "sessions.delete"],
      handlers: { "sessions.delete": () => ({ ok: true, deleted: true }) },
    });
    const dialogs = TestBed.inject(DialogService);
    expect(pane.features.menu.model()?.deleteAllowed).toBe(true);
    const refused = pane.features.menu.run({ kind: "delete" });
    await vi.waitFor(() => expect(dialogs.active()).toBeTruthy());
    dialogs.active()?.cancel();
    await refused;
    expect(pane.calls("sessions.delete")).toHaveLength(0);
    const deleting = pane.features.menu.run({ kind: "delete" });
    await vi.waitFor(() => expect(dialogs.active()).toBeTruthy());
    const dialog = dialogs.active();
    if (dialog?.kind === "confirm") {
      dialog.confirm();
    }
    await deleting;
    expect(pane.calls("sessions.delete")[0]?.[1]).toMatchObject({ key: "agent:main:task" });
  });

  it("shows the command that continues the session until the connection changes", async () => {
    const pane = await start();
    await pane.features.menu.run({ kind: "continue-in-terminal" });
    expect(pane.features.header()?.continueInTerminalCommand).toMatch(
      /^openclaw resume --handoff \S+$/u,
    );
    pane.disconnect();
    expect(pane.features.header()?.continueInTerminalCommand).toBeNull();
  });
});

describe("archive and fork", () => {
  const shortcut = () =>
    new KeyboardEvent("keydown", {
      key: "A",
      code: "KeyA",
      ctrlKey: true,
      shiftKey: true,
      cancelable: true,
    });

  it("archives with the shortcut only in the pane that is active", async () => {
    const pane = await start({
      handlers: {
        "sessions.patch": () => ({ ok: true, key: "agent:main:task", entry: { archived: true } }),
      },
    });
    expect(
      pane.features.handleArchiveSessionShortcut(new KeyboardEvent("keydown", { key: "a" })),
    ).toBe(false);
    pane.active.set(false);
    const ignored = shortcut();
    expect(pane.features.handleArchiveSessionShortcut(ignored)).toBe(true);
    expect(ignored.defaultPrevented).toBe(false);
    pane.active.set(true);
    const event = shortcut();
    expect(pane.features.handleArchiveSessionShortcut(event)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    // The gateway hears of it when the time to undo is over.
    await vi.waitFor(() => expect(pane.features.menu.model()?.session.archiving).toBe(true));
    expect(pane.features.menu.model()?.archiveAllowed).toBe(false);
    expect(pane.errors).toEqual([]);
  });

  it("opens the copy of the conversation", async () => {
    const pane = await start({
      handlers: { "sessions.create": () => ({ ok: true, key: "agent:main:copy" }) },
    });
    pane.host.currentSessionId = SESSION_ID;
    expect(await pane.features.forkConversation("Copy")).toBe("completed");
    expect(pane.calls("sessions.create")[0]?.[1]).toMatchObject({
      parentSessionKey: "agent:main:task",
    });
    expect(pane.inputs.onPaneSessionChange()).toHaveBeenCalledWith(
      "pane",
      "agent:main:copy",
      ...(vi.mocked(pane.inputs.onPaneSessionChange()).mock.calls[0]?.slice(2) ?? []),
    );
  });

  it.each(["a locked model", "no connection"])("does not copy with %s", async (obstacle) => {
    const pane = await start({
      rows: [row({ modelSelectionLocked: obstacle === "a locked model" })],
    });
    if (obstacle === "no connection") {
      pane.disconnect();
    }
    expect(await pane.features.forkConversation()).toBe("failed");
    expect(pane.calls("sessions.create")).toHaveLength(0);
    expect(pane.errors).toHaveLength(1);
  });
});

describe("the workspace", () => {
  it("reads the folder and branch, and copies them", async () => {
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: write } });
    const pane = await start({
      rows: [row({ worktree: { id: "garden", branch: "work", repoRoot: "/repo" } })],
      methods: [...METHODS, "worktrees.list"],
      handlers: {
        "worktrees.list": () => ({ worktrees: [{ id: "garden", path: "/work/garden" }] }),
      },
    });
    pane.features.menu.opened();
    await vi.waitFor(() =>
      expect(pane.features.header()).toMatchObject({
        workspaceRoot: "/work/garden",
        branch: "work",
      }),
    );
    pane.features.actions.runWorkspaceAction("copy-path", current(pane), "/work/garden", "work");
    await vi.waitFor(() => expect(pane.features.header()?.copiedAction).toBe("copy-path"));
    expect(write).toHaveBeenCalledWith("/work/garden");
    vi.unstubAllGlobals();
  });

  it("reads them again after a reconnect, which may lead to another computer", async () => {
    let path = "/work/garden";
    let platform = "darwin";
    const pane = await start({
      rows: [row({ worktree: { id: "garden", branch: "work", repoRoot: "/repo" } })],
      methods: [...METHODS, "worktrees.list", "system.info"],
      handlers: {
        "worktrees.list": () => ({ worktrees: [{ id: "garden", path }] }),
        "system.info": () => ({ platform }),
      },
    });
    const shown = () => {
      const header = pane.features.header();
      return [header?.workspaceRoot, header?.platform];
    };
    pane.features.menu.opened();
    await vi.waitFor(() => expect(shown()).toEqual(["/work/garden", "darwin"]));

    path = "/home/garden";
    platform = "linux";
    pane.disconnect();
    expect(shown()).toEqual(["/work/garden", "darwin"]);
    pane.reconnect({ client: pane.createClient() });
    await pane.listSessions();
    expect(shown()).toEqual([null, null]);
    pane.features.menu.opened();
    await vi.waitFor(() => expect(shown()).toEqual(["/home/garden", "linux"]));
  });
});

describe("moving to a project", () => {
  @Component({ template: "" })
  class ProjectDialog {
    readonly ref = inject(DIALOG_REF);
  }

  const handlers = {
    "projects.moveSessionOptions": () => ({
      available: true,
      projects: [
        { id: "garden", name: "Garden", checkouts: [{ path: "/garden", unsavedFiles: 2 }] },
        { id: "house", name: "House", checkouts: [] },
      ],
    }),
  };

  it("fails visibly while no view is installed", async () => {
    const pane = await start({ handlers });
    await pane.features.menu.run({ kind: "move-to-project" });
    expect(pane.errors).toHaveLength(1);
  });

  it("offers the projects and keeps the dialog open after a failure", async () => {
    TestBed.configureTestingModule({ providers: [provideMoveToProjectDialog(ProjectDialog)] });
    let fail = true;
    const pane = await start({
      handlers: {
        ...handlers,
        "projects.moveSession": () => {
          if (fail) {
            throw new Error("folder in use");
          }
          return { ok: true };
        },
      },
    });
    const dialogs = TestBed.inject(DialogService);
    const running = pane.features.menu.run({ kind: "move-to-project" });
    await vi.waitFor(() => expect(dialogs.active()).not.toBeNull());
    const dialog = dialogs.active();
    const state = dialog?.kind === "custom" ? dialog.data : undefined;
    if (!(state instanceof MoveToProject)) {
      throw new Error("the dialog has no state");
    }
    await vi.waitFor(() => expect(state.options().status).toBe("ready"));
    expect(state.copySummary()).toContain("2");
    await state.move();
    expect(state).toMatchObject({ moving: expect.any(Function) });
    expect([state.moving(), state.error()]).toEqual([false, "folder in use"]);
    expect(dialogs.active()).toBe(dialog);
    fail = false;
    state.choose("house");
    await state.move();
    await running;
    expect(pane.calls("projects.moveSession").at(-1)?.[1]).toEqual({
      sessionKey: "agent:main:task",
      agentId: "main",
      projectId: "house",
    });
    expect(dialogs.active()).toBeNull();
  });
});

it("leaves the main session alone", async () => {
  const pane = await start({ sessionKey: SESSION_KEY, rows: [sessionRow()] });
  expect(pane.features.menu.model()).toMatchObject({ archiveAllowed: false, deleteAllowed: false });
});
