import { createOverlay } from "@ui/components/overlay-lifecycle.ts";
import { PRESENTATION_CHANGED_EVENT } from "@ui/lib/presentation.ts";
import {
  activatePanel,
  closeSidebarNewTab,
  closeSlot,
  openSidebarNewTab,
  openSlot,
  promoteSidebarPanel,
  setSidebarDock,
  setSidebarExpanded,
  setSidebarOpen,
  SIDEBAR_GEOMETRY_COMMIT_EVENT,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { SidebarLayout, SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import { createSidebarRegionCallbackMocks } from "@ui/test-helpers/sidebar-region-callbacks.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createPanelsFixture } from "../../../pages/chat/panels/testing/pane-panels-fixture";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  element,
  eventually,
  fakeAnimationFrames,
  mountRegion,
  nativeClose,
  panelContent,
  pointerFocus,
  type TestRegion,
} from "./testing/region-fixture";

prepareJsdomForPopovers();

const slots = (...names: SidebarSlotId[]) =>
  names.reduce<SidebarLayout>((layout, slot) => openSlot(layout, slot), { columns: [] });

/** The sheet of a real pane, on the list of panels. Create it first: it sets up the test module. */
async function createMobilePane() {
  const pane = await createPanelsFixture({ mergedChrome: true, paneWidth: 390 });
  pane.panels.navigateMobileHost({ area: "panels" });
  const host = () => pane.panels.mobileHost()!;
  return {
    host,
    attach: (region: TestRegion) => region.update({ mobileHost: host(), presentation: "mobile" }),
  };
}

/** The buttons of the layout change it, as in a pane. */
function closesSlots(region: TestRegion) {
  const closeInLayout = vi.fn((slot: SidebarSlotId) => {
    region.page.layout.update((layout) => closeSlot(layout, slot));
  });
  region.page.callbacks.set(createSidebarRegionCallbackMocks({ closeSlot: closeInLayout }));
  return closeInLayout;
}

const commitsOf = (region: TestRegion) => {
  const commits: boolean[] = [];
  region.shell().addEventListener(SIDEBAR_GEOMETRY_COMMIT_EVENT, (event) => {
    // SAFETY: the detail of this event.
    commits.push((event as CustomEvent<{ widthChanged: boolean }>).detail.widthChanged);
  });
  return commits;
};

describe("the side region", () => {
  it("preserves header focus when an already locked side panel refreshes", async () => {
    fakeAnimationFrames();
    const region = await mountRegion();
    const actions = region.get<HTMLButtonElement>(".test-actions");
    actions.focus();
    await region.update({ sideFocusOrigin: () => actions, sideFocusLocked: true });
    vi.advanceTimersToNextFrame();
    expect(document.activeElement).toBe(region.get('.tabstrip-tab[aria-selected="true"]'));

    actions.focus();
    await region.update({ sideFocusOrigin: undefined, layout: { ...region.page.layout() } });
    vi.advanceTimersToNextFrame();
    expect(document.activeElement).toBe(actions);
  });

  it("returns the focus to the conversation when the lock ends", async () => {
    fakeAnimationFrames();
    const region = await mountRegion();
    const actions = region.get<HTMLButtonElement>(".test-actions");
    actions.focus();
    await region.update({ sideFocusLocked: true });
    vi.advanceTimersToNextFrame();
    expect(document.activeElement).not.toBe(actions);

    await region.update({
      sideFocusLocked: false,
      layout: setSidebarOpen(region.page.layout(), false),
    });
    expect(document.activeElement).toBe(actions);
  });

  it("restores an expanded panel from its active tab unless focus is locked", async () => {
    const region = await mountRegion({
      layout: { ...slots("workspace"), expanded: true, expandedSide: true },
    });
    const tab = region.get('.tabstrip-tab[data-tab-value="workspace"]');
    tab.click();
    expect(region.callbacks().togglePanelExpanded).toHaveBeenCalledExactlyOnceWith("workspace");

    await region.update({ sideFocusLocked: true });
    tab.click();
    expect(region.callbacks().togglePanelExpanded).toHaveBeenCalledOnce();
  });

  it("updates the conversation tab identity without relabeling other panels or their controls", async () => {
    const layout = slots("dashboard", "workspace");
    const dashboard = layout.columns[0]!.panels.find((panel) => panel.slot === "dashboard")!;
    const region = await mountRegion({ layout: promoteSidebarPanel(layout, dashboard.id) });
    const tab = '.tabstrip-tab[data-tab-value="conversation"]';
    const label = () => region.query(`${tab} .tabstrip-tab__label`)?.textContent;
    expect(label()).toBe("Chat");

    const rename = (name: string, id: string, textAvatar: string) =>
      region.update({ conversationTab: { label: name, avatar: { id, textAvatar } } });
    await rename("Research assistant", "research-assistant", "🦉");
    expect(label()).toBe("Research assistant");
    expect(region.get(tab).title).toBe("Research assistant");
    const avatar = () => region.query(`${tab} .identity-avatar__text`)?.getAttribute("data-avatar");
    expect(avatar()).toBe("🦉");
    expect(region.query('button[aria-label="Close Chat"]')).not.toBeNull();
    expect(region.all(".tabstrip-tab__label").map((node) => node.textContent)).toContain("Files");

    await rename("", "research-assistant", "🦉");
    expect(label()).toBe("Chat");
    expect(region.get(tab).title).toBe("Chat");

    await rename("Planning assistant", "planning-assistant", "🦊");
    expect(label()).toBe("Planning assistant");
    expect(avatar()).toBe("🦊");
    await region.update({ conversationTab: undefined });
    expect(label()).toBe("Chat");
  });

  it("coalesces unchanged geometry and retires disconnected measurements", async () => {
    fakeAnimationFrames();
    const region = await mountRegion();
    await region.update({ narrow: true });
    const commits = commitsOf(region);
    vi.advanceTimersToNextFrame();
    commits.length = 0;

    for (let index = 0; index < 4; index++) {
      await region.update({ layout: { ...region.page.layout() } });
    }
    expect(commits).toEqual([]);
    vi.advanceTimersToNextFrame();
    expect(commits).toEqual([false]);

    await region.update({ layout: { ...region.page.layout() } });
    region.shell().remove();
    vi.advanceTimersToNextFrame();
    expect(commits).toEqual([false]);
  });

  it("keeps the last visible geometry while parked and measures once on reveal", async () => {
    fakeAnimationFrames();
    const region = await mountRegion();
    const owner = new EventTarget();
    let presented = true;
    let width = 300;
    const read = vi.spyOn(region.get(".sidebar-region__primary"), "getBoundingClientRect");
    read.mockImplementation(() => new DOMRect(0, 0, width, 200));
    const commits = commitsOf(region);
    await region.update({ visualPresentation: { owner, isPresented: () => presented } });
    vi.advanceTimersToNextFrame();
    read.mockClear();
    commits.length = 0;

    await region.update({ layout: { ...region.page.layout() } });
    presented = false;
    owner.dispatchEvent(new Event(PRESENTATION_CHANGED_EVENT));
    width = 360;
    await region.update({ definitions: [...region.page.definitions()] });
    vi.advanceTimersToNextFrame();
    expect(read).not.toHaveBeenCalled();
    expect(commits).toEqual([]);

    presented = true;
    owner.dispatchEvent(new Event(PRESENTATION_CHANGED_EVENT));
    vi.advanceTimersToNextFrame();
    expect(read).toHaveBeenCalledTimes(1);
    expect(commits).toEqual([true]);
    await region.update({ layout: { ...region.page.layout() } });
    vi.advanceTimersToNextFrame();
    expect(commits).toEqual([true, false]);
  });

  it("opens into a type selector instead of restoring a previous tab", async () => {
    const region = await mountRegion({
      layout: setSidebarOpen({ columns: [], expanded: false }, true),
    });
    expect(region.query(".side-panel-empty--selector")).not.toBeNull();
    region.get(".side-panel-empty__type").click();
    expect(region.callbacks().openSlot).toHaveBeenCalledWith("detail");
  });

  it("keeps side tab dismissal separate from task toolbar actions", async () => {
    const region = await mountRegion();
    expect(region.query('[data-region-header="side"] .rail-header__actions')).toBeNull();
    region.get('button[aria-label="Close Review"]').click();
    expect(region.callbacks().closeSlot).toHaveBeenCalledWith("detail");
    await region.update({
      layout: setSidebarExpanded(promoteSidebarPanel(region.page.layout(), "detail"), true),
    });
    expect(region.query('[data-region-header="main"]')).toBeNull();
    expect(region.all(".tabstrip-tab__label").map((node) => node.textContent?.trim())).toEqual([
      "Chat",
    ]);
  });

  it("docks and resizes the same panel across left, right, and bottom layouts", async () => {
    const region = await mountRegion({ layout: setSidebarDock(slots("detail"), "bottom") });
    const primary = region.get(".sidebar-region__primary");
    const panel = region.get('.side-panel [data-region="side"]:not([hidden])');
    const column = () => region.page.layout().columns[0]!.id;
    const size = (target: HTMLElement, box: Partial<DOMRect>) => {
      // SAFETY: only the size is read.
      target.getBoundingClientRect = () => box as DOMRect;
    };
    const divider = () =>
      region.get(
        ".sidebar-column__divider [role=separator], .sidebar-column__divider[role=separator]",
      );
    size(primary, { height: 440 });
    size(panel, { height: 360 });
    size(region.shell(), { height: 800 });

    expect(divider().getAttribute("aria-orientation")).toBe("horizontal");
    divider().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const { resizePanel } = region.callbacks();
    const [, moved] = vi.mocked(resizePanel).mock.calls[0]!;
    expect(resizePanel).toHaveBeenNthCalledWith(1, column(), expect.any(Number), {
      persist: false,
    });
    expect(moved).toBeLessThan(360);
    expect(resizePanel).toHaveBeenLastCalledWith(column(), moved);

    await region.update({ layout: setSidebarDock(region.page.layout(), "left") });
    vi.mocked(resizePanel).mockClear();
    size(primary, { width: 800 });
    size(panel, { width: 400 });
    expect(divider().getAttribute("aria-orientation")).toBe("vertical");
    divider().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(vi.mocked(resizePanel).mock.calls[0]![1]).toBeLessThan(400);
    expect(region.get('.side-panel [data-region="side"]:not([hidden])')).toBe(panel);
  });

  it("retains app input and terminal content while minimizing until their tabs close", async () => {
    const terminal = element('<div data-panel="terminal">Terminal</div>');
    const input = element('<input aria-label="Unsaved app input" />') as HTMLInputElement;
    const region = await mountRegion({
      layout: setSidebarOpen(slots("terminal", "dashboard"), false),
    });
    await region.update({
      definitions: region.page.definitions().map((definition) => ({
        ...definition,
        view:
          definition.slot === "dashboard"
            ? panelContent(input)
            : definition.slot === "terminal"
              ? panelContent(terminal)
              : undefined,
      })),
    });
    expect(region.query('[data-panel-slot="dashboard"]')).toBeNull();
    await region.update({ layout: setSidebarOpen(region.page.layout(), true) });
    input.value = "Unsaved note";

    await region.update({ layout: setSidebarOpen(region.page.layout(), false) });
    const panel = region.get('[data-panel-slot="dashboard"]');
    expect(panel.hidden).toBe(true);
    expect(region.query(".sidebar-column__divider")).toBeNull();
    expect(input.isConnected).toBe(true);
    expect(terminal.isConnected).toBe(true);
    expect(region.get('[data-panel-slot="terminal"]').hidden).toBe(true);

    await region.update({ layout: setSidebarOpen(region.page.layout(), true) });
    expect(region.query("input")).toBe(input);
    expect(input.value).toBe("Unsaved note");
    expect(panel.hidden).toBe(false);
    expect(region.query('[data-panel="terminal"]')).toBe(terminal);

    await region.update({ layout: closeSlot(region.page.layout(), "dashboard") });
    expect(input.isConnected).toBe(false);
    expect(region.query('[data-panel="terminal"]')).toBe(terminal);
    expect(region.get('[data-panel-slot="terminal"]').hidden).toBe(false);
  });

  it("creates files, board and context only once they were on screen", async () => {
    const region = await mountRegion({ layout: slots("workspace", "detail") });
    expect(region.query('[data-panel="workspace"]')).toBeNull();
    await region.update({ layout: activatePanel(region.page.layout(), "workspace") });
    const files = region.get('[data-panel="workspace"]');
    await region.update({ layout: activatePanel(region.page.layout(), "detail") });
    expect(region.query('[data-panel="workspace"]')).toBe(files);
  });

  it("hands the owner a view that answers once the panels are there", async () => {
    const region = await mountRegion({ layout: { columns: [] } });
    expect(region.page.view?.deliverPanelEvent("browser", new Event("toggle"))).toBe(false);
    expect(region.page.view?.element).toBe(region.shell());
    const before = region.page.view;
    region.page.panelReady.mockClear();

    await region.update({ layout: slots("browser") });
    const panel = Object.assign(element("<div>Browser</div>"), { handleToggleRequest: vi.fn() });
    await region.mountPanel("browser", panel, true);
    expect(region.page.view).not.toBe(before);
    expect(region.page.panelReady).toHaveBeenCalled();
    const event = new Event("toggle");
    expect(region.page.view?.deliverPanelEvent("browser", event)).toBe(true);
    expect(panel.handleToggleRequest).toHaveBeenCalledExactlyOnceWith(event);
    expect(region.page.view?.readPanelHost("browser")).toBe(panel);

    await region.update({ alive: false });
    expect(region.page.view).toBeUndefined();
  });
});

describe("closing with the native shortcut", () => {
  it.each([false, true])(
    "claims native Close for the focused side tab and preserves its neighbor (mobile=%s)",
    async (mobile) => {
      const sheet = mobile ? await createMobilePane() : undefined;
      const region = await mountRegion({ layout: slots("workspace", "terminal") });
      await region.mountPanel("terminal", element('<textarea aria-label="Terminal"></textarea>'));
      await sheet?.attach(region);
      closesSlots(region);
      await region.settle();
      region.get("textarea").focus();

      expect(nativeClose()).toBe(true);
      await region.settle();
      expect(region.page.layout().columns[0]?.panels.map((panel) => panel.slot)).toEqual([
        "workspace",
      ]);
      expect(region.page.layout().open).toBe(true);
      if (sheet) {
        expect(sheet.host().open).toBe(true);
      }

      expect(nativeClose()).toBe(true);
      await region.settle();
      expect(region.page.layout().open).toBe(false);
      if (sheet) {
        await eventually(region, () => expect(sheet.host().open).toBe(false));
      }
    },
  );

  it("dismisses an empty mobile launcher after its own close navigation", async () => {
    const sheet = await createMobilePane();
    const region = await mountRegion({ layout: openSidebarNewTab({ columns: [] }) });
    await sheet.attach(region);
    region.page.callbacks.set({
      ...createSidebarRegionCallbackMocks(),
      newTab: {
        open: vi.fn(),
        openPanel: vi.fn(),
        finishCloseAll: vi.fn(() => true),
        close: () => {
          region.page.layout.update(closeSidebarNewTab);
          sheet.host().navigate({ area: "panels" });
          region.page.mobileHost.set(sheet.host());
        },
      },
    });
    await region.settle();
    pointerFocus(region.get('[data-region-header="side"]'));
    expect(nativeClose()).toBe(true);
    await eventually(region, () => expect(sheet.host().open).toBe(false));
    expect(region.page.layout().newTab).toBeUndefined();
  });

  it("uses current main/side roles and closes through the conversation owner", async () => {
    const region = await mountRegion({
      layout: promoteSidebarPanel(slots("conversation", "detail"), "detail"),
    });
    pointerFocus(region.get('[data-panel-slot="detail"]'));
    expect(nativeClose()).toBe(false);
    const conversation = region.get(".sidebar-region__primary");
    expect(conversation.dataset["region"]).toBe("side");
    pointerFocus(conversation);
    expect(nativeClose()).toBe(true);
    expect(region.callbacks().closeSlot).toHaveBeenCalledExactlyOnceWith("conversation");
  });

  it("routes native Browser focus by its presentation scope, not stale page focus", async () => {
    const other = await mountRegion();
    const region = await mountRegion({ layout: slots("browser") });
    await region.mountPanel(
      "browser",
      element('<div data-native-browser-scope="native-owner"></div>'),
      true,
    );
    pointerFocus(other.get("[data-panel-slot]"));
    expect(nativeClose({ browserScope: "native-owner" })).toBe(true);
    expect(region.callbacks().closeSlot).toHaveBeenCalledExactlyOnceWith("browser");
    expect(other.callbacks().closeSlot).not.toHaveBeenCalled();
  });

  it("yields native Close while a registered dialog remains native-open", async () => {
    const region = await mountRegion();
    const dialog = document.createElement("dialog");
    document.body.append(dialog);
    const overlay = createOverlay("sidebar-modal-fixture", undefined, {
      native: {
        isOpen: () => dialog.open,
        show: () => {
          dialog.open = true;
        },
        hide: () => {
          dialog.open = false;
        },
      },
    });
    overlay.bindSurface(dialog);
    onTestFinished(() => {
      overlay.dispose();
      dialog.remove();
    });
    pointerFocus(region.get("[data-panel-slot]"));
    dialog.open = true;
    expect(nativeClose()).toBe(false);
    expect(region.callbacks().closeSlot).not.toHaveBeenCalled();

    dialog.open = false;
    expect(nativeClose()).toBe(true);
    expect(region.callbacks().closeSlot).toHaveBeenCalledExactlyOnceWith("detail");
  });

  it.each(["hidden", "minimized", "destroyed", "main", "outside"] as const)(
    "does not claim native Close after %s loses side focus",
    async (state) => {
      const region = await mountRegion();
      pointerFocus(region.get("[data-panel-slot]"));
      if (state === "hidden") {
        region.shell().hidden = true;
      }
      if (state === "minimized") {
        await region.update({ layout: setSidebarOpen(region.page.layout(), false) });
      }
      if (state === "destroyed") {
        await region.update({ alive: false });
      }
      if (state === "main" || state === "outside") {
        pointerFocus(state === "main" ? region.get("[data-primary]") : document.body);
      }
      expect(nativeClose()).toBe(false);
      expect(region.callbacks().closeSlot).not.toHaveBeenCalled();
    },
  );
});

describe("opening panels", () => {
  it("delivers the launcher request after Browser is visible", async () => {
    const layout = slots("browser");
    const region = await mountRegion({ layout: openSidebarNewTab(layout) });
    const visible = vi.fn();
    const panel = Object.assign(element('<div class="browser"></div>'), {
      handleToggleRequest: (): void => visible(!panel.closest("[hidden]")),
    });
    region.page.callbacks.set({
      ...createSidebarRegionCallbackMocks(),
      newTab: {
        open: vi.fn(),
        close: vi.fn(),
        finishCloseAll: vi.fn(),
        openPanel: () => region.page.layout.set(layout),
      },
    });
    await region.update({
      definitions: region.page.definitions().map((definition) => ({
        ...definition,
        available: definition.slot === "browser",
      })),
    });
    await region.mountPanel("browser", panel, true);
    expect(panel.closest("[hidden]")).not.toBeNull();
    region.get(".side-panel-launcher button").click();
    await eventually(region, () => expect(visible).toHaveBeenCalledWith(true));
  });

  it.each([
    ["workspace", true],
    ["companion", false],
  ] as const)("opens %s with the focus on its tab: %s", async (opened, focused) => {
    const region = await mountRegion({ layout: openSidebarNewTab(slots("dashboard")) });
    const open = vi.fn((slot: SidebarSlotId) => {
      region.page.layout.update((layout) =>
        // A side chat opens beside the panels and focuses its message box itself.
        slot === "companion" ? closeSidebarNewTab(layout) : openSlot(layout, slot),
      );
    });
    region.page.callbacks.set(createSidebarRegionCallbackMocks({ openSlot: open }));
    const [base] = region.page.definitions();
    await region.update({
      definitions: [
        ...region.page.definitions().map((entry) => ({ ...entry, available: false })),
        { ...base!, slot: "companion" as const, available: false, label: "Side chat" },
      ].map((entry) => (entry.slot === opened ? { ...entry, available: true } : entry)),
    });
    const button = region.get(".side-panel-launcher button:not([aria-disabled=true])");
    button.focus();
    expect(document.activeElement).toBe(button);
    button.click();
    await eventually(region, () => expect(region.query(".side-panel-launcher")).toBeNull());
    await region.settle();
    expect(open).toHaveBeenCalledExactlyOnceWith(opened);
    expect(document.activeElement?.getAttribute("role") === "tab").toBe(focused);
  });

  it("names the reason why Browser cannot be opened", async () => {
    const region = await mountRegion({ layout: openSidebarNewTab({ columns: [] }) });
    await region.update({
      definitions: region.page
        .definitions()
        .map((definition) =>
          definition.slot === "browser"
            ? { ...definition, available: false, unavailableReason: "Turned off by the gateway" }
            : definition,
        ),
    });
    const card = region.get('.side-panel-launcher__card[aria-disabled="true"]');
    expect(card.getAttribute("aria-description")).toBe("Turned off by the gateway");
    card.click();
    expect(region.callbacks().openSlot).not.toHaveBeenCalled();
  });

  it("keeps Browser available in the plus menu to create another hosted tab", async () => {
    const region = await mountRegion({ layout: slots("browser", "workspace") });
    const panel = element("<div>Panel content</div>");
    const handleToggleRequest = vi.fn((_event: Event) =>
      expect(panel.closest("[hidden]")).toBeNull(),
    );
    Object.assign(panel, { handleToggleRequest });
    const open = vi.fn((selected: SidebarSlotId) => {
      region.page.layout.update((layout) => openSlot(layout, selected));
    });
    region.page.callbacks.set(createSidebarRegionCallbackMocks({ openSlot: open }));
    await region.update({
      definitions: region.page.definitions().map((definition) => ({
        ...definition,
        available: definition.slot === "browser",
        label: "Updated browser",
      })),
    });
    await region.mountPanel("browser", panel, true);
    expect(panel.closest("[hidden]")).not.toBeNull();
    const trigger = region.get(".side-panel-type-menu__trigger");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.click();
    await region.settle();
    const item = document.querySelector<HTMLElement>(".side-panel-type-menu__item");
    expect(item?.textContent).toContain("Updated browser");
    item?.click();

    await eventually(region, () => expect(handleToggleRequest).toHaveBeenCalled());
    expect(open).toHaveBeenCalledWith("browser");
    expect(open).toHaveBeenCalledBefore(handleToggleRequest);
    expect(handleToggleRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "openclaw:browser-toggle",
        detail: { open: true, newTab: true },
      }),
    );
  });

  it("toggles the panels with the button of the region", async () => {
    const region = await mountRegion({ externalPanelsToggle: true });
    const toggle = region.get('button[aria-expanded="true"].chat-pane__panels-toggle');
    toggle.click();
    expect(region.callbacks().setOpen).toHaveBeenLastCalledWith(false);
    await region.update({ layout: setSidebarOpen(region.page.layout(), false) });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    toggle.click();
    expect(region.callbacks().setOpen).toHaveBeenLastCalledWith(true);
  });
});
