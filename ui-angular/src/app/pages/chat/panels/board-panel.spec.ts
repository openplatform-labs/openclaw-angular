import { loadSettings } from "@ui/app/settings.ts";
import { EventStream, ValueSignal } from "@ui/lib/board/provider-signals.ts";
import {
  createNullBoardProvider,
  type BoardCommandEvent,
  type BoardProvider,
} from "@ui/lib/board/provider.ts";
import type { BoardSnapshot, BoardWidget } from "@ui/lib/board/types.ts";
import { sidebarDashboardPresentation } from "@ui/pages/chat/sidebar-layout.ts";
import { describe, expect, it, vi } from "vitest";
import { SESSION_ID, SESSION_KEY, sessionRow } from "../live-events/testing/live-chat-fixture";
import { createPanelsFixture } from "./testing/pane-panels-fixture";

type Init = NonNullable<Parameters<typeof createPanelsFixture>[0]>;

const widget = (patch: Partial<BoardWidget> = {}): BoardWidget => ({
  name: "status",
  tabId: "main",
  contentKind: "html",
  sizeW: 4,
  sizeH: 2,
  position: 0,
  grantState: "none",
  revision: 1,
  ...patch,
});
const board = (widgets: BoardWidget[], tabs = ["main"], revision = 1): BoardSnapshot => ({
  sessionKey: SESSION_KEY,
  revision,
  tabs: tabs.map((tabId, position) => ({ tabId, title: tabId, position, chatDock: "right" })),
  widgets,
});

/** A board whose content and commands the test controls. */
async function boardPane(first: BoardSnapshot, init: Init = {}) {
  const snapshot$ = new ValueSignal(first);
  const events = new EventStream<BoardCommandEvent>();
  const provider: BoardProvider = {
    ...createNullBoardProvider(SESSION_KEY),
    snapshot$,
    events,
    canMutate: true,
  };
  const onFaceChange = vi.fn();
  const pane = await createPanelsFixture({
    rows: [sessionRow()],
    ...init,
    inputs: { boardProvider: provider, onFaceChange, ...init.inputs },
  });
  return {
    ...pane,
    snapshot$,
    onFaceChange,
    command: (command: BoardCommandEvent["command"], sessionKey = SESSION_KEY) =>
      events.emit({ sessionKey, command }),
    presentation: () => sidebarDashboardPresentation(pane.host.sidebarLayout),
  };
}

describe("when the dashboard opens by itself", () => {
  it("opens with the first widget that a session gets", async () => {
    const pane = await boardPane(board([], []));
    expect(pane.panels.isSlotShown("dashboard")).toBe(false);
    pane.snapshot$.set(board([widget()]));
    await pane.settle();
    expect(pane.panels.isSlotShown("dashboard")).toBe(true);
    expect(pane.onFaceChange).toHaveBeenCalledWith("pane", SESSION_KEY, "dashboard");
  });

  it("stays closed when the session already had widgets", async () => {
    const pane = await boardPane(board([widget()]));
    pane.snapshot$.set(board([widget(), widget({ name: "second" })], ["main"], 2));
    await pane.settle();
    expect(pane.panels.isSlotShown("dashboard")).toBe(false);
  });

  it("respects a layout that the user stored", async () => {
    const pane = await boardPane(board([], []));
    pane.panels.callbacks().openSlot("context");
    pane.snapshot$.set(board([widget()]));
    await pane.settle();
    expect(pane.panels.isSlotShown("dashboard")).toBe(false);
  });

  it("opens for a route to the dashboard, as large as the session has it by default", async () => {
    const pane = await boardPane(board([widget()]), {
      rows: [sessionRow({ boardFace: "dashboard", boardPresentation: "expanded" })],
      inputs: { routeFace: "dashboard" },
    });
    pane.host.sessionsResult = pane.chat.sessions.state.result;
    await pane.settle();
    expect(pane.panels.isSlotShown("dashboard")).toBe(true);
    expect(pane.presentation()).toBe("expanded");
    // The route opened it, so it is not a choice to store.
    expect(loadSettings().sidebarSessionLayouts?.[SESSION_KEY]).toBeUndefined();
  });

  it("does not open again after the user closed it", async () => {
    const pane = await boardPane(board([widget()]), {
      inputs: { routeFace: "dashboard", dashboardExpanded: true },
    });
    expect(pane.panels.isSlotShown("dashboard")).toBe(true);
    pane.panels.callbacks().closeSlot("dashboard");
    pane.snapshot$.set(board([widget(), widget({ name: "second" })], ["main"], 2));
    await pane.settle();
    expect(pane.panels.isSlotShown("dashboard")).toBe(false);
  });
});

describe("commands of the agent for the board", () => {
  it("shows the tab that the agent names", async () => {
    const pane = await boardPane(board([widget(), widget({ tabId: "logs" })], ["main", "logs"]));
    expect(pane.panels.resolveBoardView().activeTabId).toBe("main");
    pane.command({ kind: "focus_tab", tabId: "missing" });
    expect(pane.panels.isSlotShown("dashboard")).toBe(false);
    pane.command({ kind: "focus_tab", tabId: "logs" });
    expect(pane.panels.resolveBoardView().activeTabId).toBe("logs");
    expect(pane.presentation()).toBe("split");
  });

  it("ignores another session and a pane that is not shown", async () => {
    const pane = await boardPane(board([widget()]));
    pane.command({ kind: "set_chat_dock", dock: "hidden" }, "agent:main:other");
    pane.present(false);
    pane.command({ kind: "set_chat_dock", dock: "hidden" });
    expect(pane.panels.isSlotShown("dashboard")).toBe(false);
    pane.present(true);
    pane.command({ kind: "set_chat_dock", dock: "hidden" });
    expect(pane.presentation()).toBe("expanded");
  });
});

describe("a widget that fills the dashboard", () => {
  it("has its menu in the header of the pane", async () => {
    const pane = await boardPane(board([widget({ sizeW: 12 })]), { rows: [sessionRow()] });
    pane.host.sessionsResult = pane.chat.sessions.state.result;
    expect(pane.panels.pageBoardWidgetMenu()).toBeUndefined();
    pane.panels.showDashboard(true);
    await pane.settle();
    const menu = pane.panels.pageBoardWidgetMenu();
    expect(menu).toMatchObject({ widget: { name: "status" }, canMutate: true });

    const select = vi.fn();
    const source = pane.data().dashboard;
    expect(source).toMatchObject({ pageWidgetName: "status" });
    // Without a mounted board there is nothing to select.
    menu?.onSelect("remove");
    if (source) {
      source.owner.boardView = {
        isConnected: true,
        snapshot: { sessionKey: SESSION_KEY },
        session: source.session,
        selectPageWidgetMenuItem: select,
      } as unknown as NonNullable<typeof source.owner.boardView>;
    }
    menu?.onSelect("remove");
    expect(select).toHaveBeenCalledExactlyOnceWith("status", 1, "remove");
  });
});

describe("the board of the gateway", () => {
  const init: Init = {
    methods: ["board.get", "board.update"],
    handlers: { "board.get": () => board([widget()]) },
  };

  it("is read once, kept up to date with the permissions, and released", async () => {
    const pane = await createPanelsFixture(init);
    expect(pane.panels.boardReady()).toBe(true);
    expect(pane.chat.calls("board.get")).toHaveLength(1);
    expect(pane.panels.resolveBoardView()).toMatchObject({ available: true, hasBoard: true });
    expect(pane.panels.isBoardPanelAvailable()).toBe(true);

    pane.chat.disconnect();
    await pane.settle();
    // The last content stays while the connection returns.
    expect(pane.panels.resolveBoardView().hasBoard).toBe(true);
    expect(pane.boardEvents.size).toBe(1);
    pane.destroy();
    expect(pane.boardEvents.size).toBe(0);
  });

  it("is empty and unavailable without the method", async () => {
    const pane = await createPanelsFixture();
    expect(pane.panels.isBoardPanelAvailable()).toBe(false);
    expect(pane.panels.boardReady()).toBe(false);
    expect(pane.panels.resolveBoardView().hasBoard).toBe(false);
  });

  it("changes with the session in the same call", async () => {
    const pane = await createPanelsFixture(init);
    const first = pane.panels.resolveBoardView().provider;
    pane.host.sessionKey = "agent:main:other";
    expect(pane.panels.resolveBoardView().provider).not.toBe(first);
    expect(pane.panels.resolveBoardConversation()).toMatchObject({
      sessionKey: "agent:main:other",
    });
  });
});

describe("the default view of a session", () => {
  const patches = (pane: Awaited<ReturnType<typeof boardPane>>) =>
    pane.chat.calls("sessions.patch").map(([, params]) => params);

  async function defaultPane(
    patch: (params: unknown) => unknown = () => ({
      ok: true,
      key: SESSION_KEY,
      entry: { sessionId: SESSION_ID },
    }),
  ) {
    const pane = await boardPane(board([widget()]), {
      methods: ["sessions.patch"],
      handlers: { "sessions.patch": patch },
    });
    pane.host.sessionsResult = pane.chat.sessions.state.result;
    pane.panels.showDashboard(true);
    return pane;
  }

  it("saves the view of the moment, once", async () => {
    const pane = await defaultPane();
    const action = pane.panels.dashboardDefaultMenuAction();
    if (!action || !("onActivate" in action)) {
      throw new Error("The view can be saved");
    }
    action.onActivate();
    expect(pane.panels.dashboardDefaultMenuAction()).toMatchObject({ disabled: true });
    action.onActivate();
    await pane.settle();
    expect(patches(pane)).toHaveLength(1);
    expect(patches(pane)[0]).toMatchObject({
      key: SESSION_KEY,
      boardFace: "dashboard",
      boardPresentation: "expanded",
    });
    expect(pane.publishHeaderError).not.toHaveBeenCalled();
  });

  it("reports a failure to the header, unless the session changed", async () => {
    const pane = await defaultPane(() => {
      throw new Error("Not saved");
    });
    const activate = () => {
      const action = pane.panels.dashboardDefaultMenuAction();
      if (action && "onActivate" in action) {
        action.onActivate();
      }
    };
    activate();
    await pane.settle();
    expect(pane.publishHeaderError).toHaveBeenCalledTimes(1);
    expect(pane.panels.dashboardDefaultMenuAction()).toMatchObject({ disabled: false });

    activate();
    pane.host.sessionKey = "agent:main:other";
    await pane.settle();
    expect(pane.publishHeaderError).toHaveBeenCalledTimes(1);
  });

  it("is a statement when the view already is the default", async () => {
    const pane = await boardPane(board([widget()]), {
      methods: ["sessions.patch"],
      rows: [sessionRow({ boardFace: "dashboard", boardPresentation: "split" })],
    });
    pane.host.sessionsResult = pane.chat.sessions.state.result;
    expect(pane.panels.dashboardDefaultMenuAction()).toBeUndefined();
    pane.panels.showDashboard(false);
    expect(pane.panels.dashboardDefaultMenuAction()).toMatchObject({ kind: "status" });
  });
});
