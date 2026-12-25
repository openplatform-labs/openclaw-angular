import { openSlot, setSidebarExpanded, sidebarDock } from "@ui/pages/chat/sidebar-layout.ts";
import { expect, it, vi } from "vitest";
import { chatPaneLayoutModel } from "./layout-model";
import type { ChatPaneLayoutMenuProps } from "./pane-header.types";

const definitions = [
  { slot: "conversation", label: "Chat" },
  { slot: "detail", label: "Details" },
] as const;
const open = openSlot({ columns: [] }, "detail");
const model = (patch: Partial<ChatPaneLayoutMenuProps> = {}) =>
  chatPaneLayoutModel({
    paneId: "pane-1",
    narrow: false,
    sidebarLayout: open,
    panelDefinitions: definitions,
    onLayoutChange: vi.fn(),
    ...patch,
  });
const ids = (patch?: Partial<ChatPaneLayoutMenuProps>) =>
  model(patch).actions.map(({ id }) => id);

it("offers what the open panels allow", () => {
  expect(ids({ onToggleSidePanel: vi.fn(), onCloseSidePanel: vi.fn() })).toEqual([
    "focus",
    "swap",
    "expand-side-panel",
    "close-side-panel",
    "side-panel",
    "dock-left",
    "dock-right",
    "dock-bottom",
  ]);
  expect(ids({ narrow: true })).toEqual(["focus", "swap"]);
  expect(ids({ sidebarLayout: setSidebarExpanded(open, true) })).toEqual(["focus"]);
  expect(ids({ sidebarLayout: { columns: [], open: false } })).toEqual([]);
  expect(ids({ onLayoutChange: undefined })).toEqual([]);
});

it("splits only a wide pane, and closes any", () => {
  const actions = {
    sidebarLayout: undefined,
    onSplitDown: vi.fn(),
    onSplitRight: vi.fn(),
    onClosePane: vi.fn(),
    onOpenSplitView: vi.fn(),
  };
  expect(ids(actions)).toEqual(["open-split-view", "split-down", "split-right", "close-pane"]);
  expect(ids({ ...actions, narrow: true })).toEqual(["open-split-view", "close-pane"]);
  for (const action of model({ ...actions, actionsDisabled: true }).actions) {
    expect(action.kind !== "status" && action.disabled).toBe(true);
  }
});

it("tells the owner of the layout what kind of change it was", () => {
  const onLayoutChange = vi.fn<NonNullable<ChatPaneLayoutMenuProps["onLayoutChange"]>>();
  const run = (id: string) => {
    const action = model({ onLayoutChange }).actions.find((candidate) => candidate.id === id);
    if (!action || action.kind === "status") {
      throw new Error(`No action ${id}`);
    }
    void action.onActivate();
  };
  run("dock-left");
  expect(sidebarDock(onLayoutChange.mock.lastCall![0])).toBe("left");
  expect(onLayoutChange.mock.lastCall![1]).toEqual({ geometryOnly: true });
  run("focus");
  expect(onLayoutChange.mock.lastCall![0].expanded).toBe(true);
  expect(onLayoutChange.mock.lastCall![1]).toEqual({ dashboardPresentation: "personal" });
});
