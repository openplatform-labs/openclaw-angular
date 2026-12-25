import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { describe, expect, it, vi } from "vitest";
import { createPanelsFixture } from "./testing/pane-panels-fixture";

const phone = (init: Parameters<typeof createPanelsFixture>[0] = {}) =>
  createPanelsFixture({ mergedChrome: true, paneWidth: 390, ...init });

function button() {
  const element = document.createElement("button");
  // jsdom has no layout, so it cannot say what is visible.
  element.checkVisibility = () => true;
  document.body.append(element);
  return element;
}

describe("the sheet of the phone layout", () => {
  it("exists only in the phone layout of a page", async () => {
    const wide = await createPanelsFixture();
    expect(wide.panels.usesMobileHost()).toBe(false);
    expect(wide.panels.mobileHost()).toBeUndefined();
    wide.panels.navigateMobileHost({ area: "details" });
    expect(wide.requestSessionDetails).not.toHaveBeenCalled();

    wide.mergedChrome.set(true);
    expect(wide.panels.mobileHost()).toMatchObject({ open: false });
    wide.inputs.compact.set(true);
    expect(wide.panels.mobileHost()).toBeUndefined();
  });

  it("shows a panel that opens, and the conversation again when it closes", async () => {
    const pane = await phone();
    const source = button();
    pane.panels.callbacks().openSlot("context");
    expect(pane.panels.mobileHost()).toMatchObject({
      open: true,
      destination: { area: "panels", slot: "context" },
    });
    expect(pane.panels.isSlotShown("context")).toBe(true);

    pane.panels.navigateMobileHost({ area: "panels", slot: "context" }, source);
    pane.panels.mobileHost()?.close();
    expect(pane.panels.mobileHost()?.open).toBe(false);
    expect(document.activeElement).toBe(source);
    source.remove();
  });

  it("takes the mount of the details without asking for it again", async () => {
    const { panels } = await phone();
    const setDetailsMount = panels.mobileHost()?.setDetailsMount;
    const mount = document.createElement("div");
    setDetailsMount?.(mount);
    expect(panels.mobileHost()?.detailsMount).toBe(mount);
    expect(panels.mobileHost()?.setDetailsMount).toBe(setDetailsMount);
  });

  it("goes back to the details that opened a panel", async () => {
    const pane = await phone();
    pane.panels.navigateMobileHost({ area: "details" });
    expect(pane.requestSessionDetails).toHaveBeenCalledTimes(1);
    pane.panels.onSidebarPanelOpened("subagents");
    pane.panels.mobileHost()?.back();
    expect(pane.panels.mobileHost()?.destination).toEqual({ area: "details" });
  });

  it("returns the focus to the control that opened a review", async () => {
    const pane = await phone();
    const source = button();
    // SAFETY: the detail panel is not rendered here.
    const content = { kind: "session-diff" } as unknown as SidebarContent;
    pane.panels.navigateMobileHost({ area: "details" });
    pane.panels.openReview(content, source);
    expect(pane.host.sidebarContent).toBe(content);
    expect(pane.panels.mobileHost()?.destination).toMatchObject({
      slot: "detail",
      backTo: { area: "details" },
    });
    pane.panels.mobileHost()?.back();
    await pane.settle();
    expect(document.activeElement).toBe(source);
    source.remove();
  });

  it("makes room while the user writes", async () => {
    const pane = await phone();
    pane.panels.navigateMobileHost({ area: "panels", slot: "context" });
    pane.panels.mobileHost()?.onComposerEditingChange(true);
    expect(pane.panels.mobileHost()).toMatchObject({ open: true, suspended: true });
    pane.panels.mobileHost()?.onComposerEditingChange(false);
    expect(pane.panels.mobileHost()?.suspended).toBe(false);
  });

  it("remembers its height per mode and returns to the dock height", async () => {
    const pane = await phone();
    pane.panels.navigateMobileHost({ area: "panels" });
    pane.panels.mobileHost()?.toggleExpanded(400);
    expect(pane.panels.mobileHost()).toMatchObject({ mode: "expanded", reservedHeight: 400 });
    pane.panels.mobileHost()?.resize(300, "dock", 0);
    expect(pane.panels.mobileHost()).toMatchObject({ mode: "dock", height: 300 });
  });

  it("starts closed for another conversation and after the pane was hidden", async () => {
    const pane = await phone();
    pane.panels.navigateMobileHost({ area: "details" });
    pane.panels.beforeSessionChange("agent:main:other");
    pane.host.sessionKey = "agent:main:other";
    expect(pane.panels.mobileHost()).toMatchObject({
      open: false,
      destination: { area: "panels" },
    });

    pane.panels.navigateMobileHost({ area: "details" });
    pane.panels.beforeSessionChange("agent:main:other");
    expect(pane.panels.mobileHost()?.open).toBe(true);
    pane.present(false);
    expect(pane.panels.mobileHost()?.open).toBe(false);
  });

  it("closes a list of versions with its conversation", async () => {
    const pane = await createPanelsFixture();
    const close = vi.fn(() => pane.panels.onHeaderVersionsOpenChange(false));
    pane.panels.onHeaderVersionsOpenChange(true, close);
    pane.panels.beforeSessionChange(pane.host.sessionKey);
    expect(close).not.toHaveBeenCalled();
    pane.panels.beforeSessionChange("agent:main:other");
    expect(close).toHaveBeenCalledTimes(1);
  });
});
