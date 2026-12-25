import { loadSettings } from "@ui/app/settings.ts";
import { normalizeSidebarLayout } from "@ui/pages/chat/sidebar-layout-normalize.ts";
import {
  isSidebarSlotVisible,
  openSlot,
  promoteSidebarPanel,
} from "@ui/pages/chat/sidebar-layout.ts";
import { describe, expect, it, vi } from "vitest";
import { sessionRow } from "../live-events/testing/live-chat-fixture";
import { createPanelsFixture } from "./testing/pane-panels-fixture";

const OTHER_SESSION = "agent:main:other";
const storedSlots = (sessionKey: string) =>
  loadSettings().sidebarSessionLayouts?.[sessionKey]?.columns.flatMap((column) =>
    column.panels.map((panel) => panel.slot),
  );

describe("the side region of a wide pane", () => {
  it("opens a panel, stores it for the session and shows it beside the conversation", async () => {
    const pane = await createPanelsFixture();
    expect(pane.slots()).not.toContain("subagents");

    pane.panels.callbacks().openSlot("subagents");
    expect(pane.panels.isSlotShown("subagents")).toBe(true);
    expect(pane.panels.isSlotShown("conversation")).toBe(true);
    expect(isSidebarSlotVisible(pane.panels.layout(), "subagents")).toBe(true);
    expect(storedSlots(pane.host.sessionKey)).toContain("subagents");

    pane.panels.callbacks().closeSlot("subagents");
    expect(pane.panels.isSlotShown("subagents")).toBe(false);
    expect(storedSlots(pane.host.sessionKey)).not.toContain("subagents");
  });

  it("keeps the panels of another session apart", async () => {
    const pane = await createPanelsFixture();
    pane.panels.callbacks().openSlot("context");
    pane.panels.beforeSessionChange(OTHER_SESSION);
    pane.host.sessionKey = OTHER_SESSION;
    pane.host.sidebarLayout = normalizeSidebarLayout(undefined);
    pane.panels.callbacks().openSlot("workspace");
    expect(storedSlots(OTHER_SESSION)).not.toContain("context");
    expect(storedSlots("agent:main:main")).toContain("context");
  });

  it("replaces the new tab by the panel that was chosen in it", async () => {
    const pane = await createPanelsFixture();
    const { callbacks } = pane.panels;
    callbacks().openSlot("subagents");
    callbacks().newTab?.open();
    expect(pane.host.sidebarLayout.newTab).toBeDefined();
    callbacks().newTab?.openPanel("context");
    expect(pane.host.sidebarLayout.newTab).toBeUndefined();
    expect(pane.panels.isSlotShown("context")).toBe(true);
    expect(pane.slots()).toContain("subagents");
  });

  it("stores only the size that fits when a divider moves", async () => {
    const pane = await createPanelsFixture({ paneWidth: 1000 });
    pane.panels.callbacks().openSlot("subagents");
    const column = pane.panels.savedLayout().columns[0];
    pane.panels.callbacks().resizePanel(column?.id ?? "", 5000);
    const width = pane.host.sidebarLayout.columns[0]?.width ?? Infinity;
    expect(width).toBeLessThan(1000);
    expect(storedSlots(pane.host.sessionKey)).toContain("subagents");
  });

  it("commands of an earlier render act on the layout of the moment", async () => {
    const pane = await createPanelsFixture();
    const { openPanelSlot } = pane.panels.rails();
    openPanelSlot("subagents");
    openPanelSlot("context");
    expect(pane.slots()).toEqual(expect.arrayContaining(["subagents", "context"]));
  });

  it("hides and shows a conversation that is beside another panel", async () => {
    const pane = await createPanelsFixture();
    const layout = openSlot(normalizeSidebarLayout(undefined), "context");
    pane.panels.commitSidebarLayout(promoteSidebarPanel(layout, "context"));
    expect(pane.panels.isSlotShown("conversation")).toBe(true);
    pane.panels.toggleConversationPanel();
    expect(pane.panels.isSlotShown("conversation")).toBe(false);
    pane.panels.toggleConversationPanel();
    expect(pane.panels.isSlotShown("conversation")).toBe(true);
  });

  it("opens a dock with the conversation, whatever was stored", async () => {
    const pane = await createPanelsFixture({ inputs: { compact: true } });
    const stored = openSlot(normalizeSidebarLayout(undefined), "context");
    const restored = pane.panels.restorePaneSidebarLayout(stored);
    expect(restored).toMatchObject({ open: false, expanded: false });

    pane.inputs.compact.set(false);
    expect(pane.panels.restorePaneSidebarLayout(stored)).toBe(stored);
  });
});

describe("the layout that is stored for the session", () => {
  it("is what a new pane starts with", async () => {
    const stored = openSlot(normalizeSidebarLayout(undefined), "context");
    const pane = await createPanelsFixture({ layouts: { "agent:main:main": stored } });
    expect(pane.panels.isSlotShown("context")).toBe(true);
  });

  it("survives a reconnect with what is open but not stored", async () => {
    const pane = await createPanelsFixture();
    pane.panels.commitSidebarLayout(openSlot(pane.host.sidebarLayout, "context"), {
      persist: false,
    });
    pane.chat.disconnect();
    await pane.settle();
    pane.chat.reconnect();
    await pane.settle();
    expect(pane.panels.isSlotShown("context")).toBe(true);
  });

  it("replaces what is open when another account connects", async () => {
    const pane = await createPanelsFixture();
    pane.panels.commitSidebarLayout(openSlot(pane.host.sidebarLayout, "context"), {
      persist: false,
    });
    pane.chat.reconnect({ client: pane.chat.createClient() });
    await pane.settle();
    expect(pane.panels.isSlotShown("context")).toBe(false);

    pane.panels.callbacks().openSlot("subagents");
    pane.panels.commitSidebarLayout(openSlot(pane.host.sidebarLayout, "context"), {
      persist: false,
    });
    pane.chat.reconnect({ client: pane.chat.createClient() });
    await pane.settle();
    expect(pane.slots()).toEqual(["subagents"]);
  });

  it("follows a session that gets another name", async () => {
    const pane = await createPanelsFixture();
    pane.panels.callbacks().openSlot("context");
    pane.host.sessionKey = "agent:main:renamed";
    await pane.settle();
    expect(pane.panels.isSlotShown("context")).toBe(true);
    expect(storedSlots("agent:main:renamed")).toContain("context");
  });
});

describe("the files of the session", () => {
  it("reads them when their panel opens and not before", async () => {
    const list = vi.fn(() => ({ sessionKey: "agent:main:main", files: [] }));
    const pane = await createPanelsFixture({
      methods: ["sessions.files.list"],
      handlers: { "sessions.files.list": list },
    });
    pane.host.agentsList = pane.chat.agents.current.agentsList;
    await pane.settle();
    expect(list).not.toHaveBeenCalled();
    expect(pane.panels.rails().sessionWorkspace.collapsed).toBe(true);

    pane.panels.rails().sessionWorkspace.onToggleCollapsed();
    await pane.settle();
    expect(list).toHaveBeenCalledTimes(1);
    expect(pane.panels.rails().sessionWorkspace.collapsed).toBe(false);
    expect(pane.panels.rails().sessionWorkspace.loading).toBe(false);
    expect(pane.data().workspace).toMatchObject({ collapsed: false });
  });

  it("does not read them while the pane is hidden", async () => {
    const list = vi.fn(() => ({ sessionKey: "agent:main:main", files: [] }));
    const pane = await createPanelsFixture({
      methods: ["sessions.files.list"],
      handlers: { "sessions.files.list": list },
      rows: [sessionRow()],
    });
    pane.host.agentsList = pane.chat.agents.current.agentsList;
    pane.present(false);
    pane.panels.callbacks().openSlot("workspace");
    await pane.settle();
    expect(list).not.toHaveBeenCalled();
    pane.present(true);
    await pane.settle();
    expect(list).toHaveBeenCalledTimes(1);
  });
});
