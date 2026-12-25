import { TestBed } from "@angular/core/testing";
import { showConfirmDialog } from "@ui/components/confirm-dialog.ts";
import { iconData } from "@ui/components/icon-data.ts";
import {
  PANEL_HOSTED_TABS_CHANGE_EVENT,
  type PanelHostedTab,
  type PanelHostedTabsElement,
} from "@ui/components/panel-hosted-tabs.ts";
import type { LinkFaviconFetcher } from "@ui/pages/chat/link-favicon-cache.ts";
import {
  activatePanel,
  closeSlot,
  openSlot,
  promoteSidebarPanel,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import { createSidebarRegionCallbackMocks } from "@ui/test-helpers/sidebar-region-callbacks.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { createPanelsFixture } from "../../../pages/chat/panels/testing/pane-panels-fixture";
import { DialogHost } from "../../../shared/dialogs/dialog-host";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  element,
  eventually,
  mountRegion,
  nativeClose,
  panelContent,
  pointerFocus,
  testDefinitions,
  type TestRegion,
} from "./testing/region-fixture";

prepareJsdomForPopovers();

const makeTab = (
  id: string,
  label: string,
  icon: unknown,
  extra: Partial<PanelHostedTab> = {},
): PanelHostedTab => ({ id, label, icon, ...extra }) as PanelHostedTab;
const firstTab = makeTab("remote:page:1", "First page", iconData.globe, {
  url: "https://first.example/a",
});
const secondTab = makeTab("native:page:2", "Second page", iconData.monitor, {
  url: "https://second.example/b",
});
const tabs = [firstTab, secondTab];

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

async function mount(
  options: {
    tabs?: PanelHostedTab[];
    fetchFavicon?: LinkFaviconFetcher;
    slot?: SidebarSlotId;
    /** The panel registers its element, or its definition names it. */
    wrapped?: boolean;
  } = {},
) {
  const slot = options.slot ?? "browser";
  const panel = Object.assign(document.createElement("div"), {
    hostedTabs: options.tabs ?? tabs,
    activeHostedTabId: "remote:page:1",
    selectHostedTab: vi.fn(),
    closeHostedTab: vi
      .fn<(id: string) => Promise<void | boolean | "verified">>()
      .mockResolvedValue(undefined),
    handleToggleRequest: vi.fn(),
  }) satisfies PanelHostedTabsElement;
  const wrapped = options.wrapped !== false;
  const content = wrapped ? element("<section></section>") : panel;
  if (wrapped) {
    content.append(panel);
  }
  const region = await mountRegion({
    layout: activatePanel(
      openSlot(openSlot(openSlot({ columns: [] }, "detail"), slot), "workspace"),
      slot,
    ),
    definitions: testDefinitions(
      { [slot]: panelContent(content, wrapped ? panel : undefined) },
      [],
    ).map((definition) =>
      wrapped || definition.slot !== slot ? definition : { ...definition, panelHost: panel },
    ),
    fetchFavicon: options.fetchFavicon,
  });
  const changed = async (hostedTabs = panel.hostedTabs) => {
    panel.hostedTabs = hostedTabs;
    panel.dispatchEvent(
      new CustomEvent(PANEL_HOSTED_TABS_CHANGE_EVENT, { bubbles: true, composed: true }),
    );
    await region.settle();
  };
  await changed();
  const page = (id: string) => region.get(`.tabstrip-tab[data-tab-value="hosted:${slot}:${id}"]`);
  const icon = (id: string, selector: string) =>
    page(id).querySelector(`.tabstrip-tab__icon ${selector}`);
  return { panel, region, changed, page, icon };
}

function closeFocused(region: TestRegion, source: "native" | "header") {
  pointerFocus(region.get('[data-region-header="side"]'));
  if (source === "header") {
    region.get('button[aria-label="Close tab: First page"]').click();
    return;
  }
  expect(nativeClose()).toBe(true);
}

function closesSlots(region: TestRegion) {
  const close = vi.fn((slot: SidebarSlotId) => {
    region.page.layout.update((layout) => closeSlot(layout, slot));
  });
  region.page.callbacks.set(createSidebarRegionCallbackMocks({ closeSlot: close }));
  return close;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([true, false])("delivers panel commands with wrapped=%s", async (wrapped) => {
  const { panel, region } = await mount({ wrapped });
  const event = new CustomEvent("openclaw:browser-toggle", {
    detail: { open: true, newTab: true },
  });
  expect(region.page.view?.deliverPanelEvent("browser", event)).toBe(true);
  expect(panel.handleToggleRequest).toHaveBeenCalledExactlyOnceWith(event);
});

it("restores an expanded hosted panel only from its active page tab", async () => {
  const { region, page } = await mount();
  await region.update({
    layout: { ...region.page.layout(), expanded: true, expandedSide: true },
  });
  page(firstTab.id).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect(region.callbacks().togglePanelExpanded).toHaveBeenCalledExactlyOnceWith("browser");
  page(secondTab.id).click();
  expect(region.callbacks().togglePanelExpanded).toHaveBeenCalledTimes(1);
});

it("drags passive header chrome while keeping changing tabs and controls interactive", async () => {
  const postMessage = vi.fn();
  vi.stubGlobal("webkit", { messageHandlers: { openclawWindowDrag: { postMessage } } });
  const { panel, region, changed } = await mount();
  await region.update({
    definitions: region.page.definitions().map((definition) => ({
      ...definition,
      available: definition.slot === "browser" || definition.slot === "terminal",
    })),
  });
  const press = (target: Element) => {
    postMessage.mockClear();
    const event = new MouseEvent("mousedown", {
      bubbles: true,
      composed: true,
      cancelable: true,
      button: 0,
    });
    target.dispatchEvent(event);
    return event;
  };

  for (const pages of [[firstTab], tabs, [secondTab], []]) {
    await changed(pages);
    for (const selector of [".side-panel__header", ".side-panel__header-tabs"]) {
      expect(press(region.get(selector)).defaultPrevented).toBe(true);
      expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "window-drag" });
    }
    for (const target of [
      ...region.all(
        ".side-panel__header .tabstrip-tab, .side-panel__header .tabstrip-tab__label, .side-panel__header button, .side-panel__header button svg",
      ),
      panel,
    ]) {
      expect(press(target).defaultPrevented).toBe(false);
      expect(postMessage).not.toHaveBeenCalled();
    }
  }
});

it("activates the Browser panel before selecting a hosted id containing colons", async () => {
  const { region, panel, page } = await mount();
  const select = panel.selectHostedTab;
  await region.update({ layout: activatePanel(region.page.layout(), "workspace") });
  page(secondTab.id).click();
  const { activatePanel: activate } = region.callbacks();
  expect(activate).toHaveBeenCalledExactlyOnceWith("browser");
  expect(select).toHaveBeenCalledExactlyOnceWith(secondTab.id, expect.any(MouseEvent));
  expect(activate).toHaveBeenCalledBefore(select);
  await region.update({ layout: activatePanel(region.page.layout(), "browser") });
  page(secondTab.id).click();
  expect(activate).toHaveBeenCalledTimes(1);
  expect(select).toHaveBeenCalledTimes(2);
});

it("claims native Back only while a file is active, even without panel focus", async () => {
  const dom = installDialogDom();
  onTestFinished(() => {
    dom.restore();
    prepareJsdomForPopovers();
  });
  TestBed.configureTestingModule({ providers: [provideUiDialogs()] });
  // Loaded here, because the first import takes longer than waitFor does.
  await import("../../../shared/dialogs/confirm-dialog");
  const dialogs: HTMLElement = TestBed.createComponent(DialogHost).nativeElement;
  // TestBed takes the elements that carry its id out of the document when it makes the region.
  dialogs.removeAttribute("id");
  document.body.append(dialogs);
  const { panel, region } = await mount({ slot: "workspace", tabs: [firstTab] });
  const back = () =>
    window.dispatchEvent(new Event("openclaw:native-file-back", { cancelable: true }));
  const answer = Promise.withResolvers<boolean>();
  panel.closeHostedTab.mockImplementationOnce(() => {
    void showConfirmDialog({
      title: "Save changes?",
      message: "Keep edits?",
      confirmLabel: "Save",
    }).then(answer.resolve);
    return answer.promise;
  });
  expect(back()).toBe(false);
  await vi.waitFor(async () => {
    await region.settle();
    await dom.completeFrames();
    expect(document.querySelector("dialog[open]")).not.toBeNull();
  });
  expect(back()).toBe(false);
  await dom.completeFrames();
  await expect(answer.promise).resolves.toBe(false);
  expect(panel.closeHostedTab).toHaveBeenCalledExactlyOnceWith(firstTab.id);
  await region.update({ layout: openSlot(region.page.layout(), "dashboard") });
  expect(back()).toBe(true);
  await region.update({
    layout: promoteSidebarPanel(region.page.layout(), "workspace"),
    canGoBackInFiles: () => false,
  });
  expect(back()).toBe(true);
  await region.update({ canGoBackInFiles: () => true });
  expect(back()).toBe(false);
  expect(panel.closeHostedTab).toHaveBeenCalledTimes(2);
  expect(region.callbacks().closeSlot).not.toHaveBeenCalled();
});

it.each([false, true])("closes pages before the empty panel (native=%s)", async (native) => {
  const { region, panel, changed } = await mount();
  const close = (label: string) => {
    if (native) {
      expect(nativeClose()).toBe(true);
    } else {
      region.get(`button[aria-label="${label}"]`).click();
    }
  };
  if (native) {
    pointerFocus(region.get('[data-region-header="side"]'));
  }
  close("Close tab: First page");
  expect(panel.closeHostedTab).toHaveBeenCalledExactlyOnceWith("remote:page:1");
  expect(region.callbacks().closeSlot).not.toHaveBeenCalled();
  await changed([]);
  expect(region.page.layout().open).toBe(true);
  close("Close Browser");
  expect(panel.closeHostedTab).toHaveBeenCalledOnce();
  expect(region.callbacks().closeSlot).toHaveBeenCalledExactlyOnceWith("browser");
});

it.each(["header", "native"] as const)(
  "keeps the panel open after a failed %s close",
  async (source) => {
    const { region, panel, changed } = await mount({ tabs: [firstTab] });
    await region.update({ presentation: "desktop" });
    const close = closesSlots(region);
    panel.closeHostedTab.mockImplementation(async () => {
      await changed([]);
      return false;
    });
    await region.settle();
    closeFocused(region, source);
    await panel.closeHostedTab.mock.results[0]!.value;
    await region.settle();
    expect(close).not.toHaveBeenCalled();
  },
);

it.each([
  { presentation: "desktop", sessionChanged: false, source: "native" },
  { presentation: "desktop", sessionChanged: false, source: "header" },
  { presentation: "mobile", sessionChanged: false, source: "native" },
  { presentation: "mobile", sessionChanged: true, source: "native" },
  { presentation: "mobile", sessionChanged: true, source: "header" },
] as const)(
  "finishes $presentation hosted Close only in its initiating session ($source, changed=$sessionChanged)",
  async ({ presentation, sessionChanged, source }) => {
    // The pane sets up the test module, so it comes first.
    const pane =
      presentation === "mobile"
        ? await createPanelsFixture({ mergedChrome: true, paneWidth: 390 })
        : undefined;
    const { region, panel, changed } = await mount({ tabs: [firstTab], slot: "workspace" });
    const mobileHost = () => pane!.panels.mobileHost()!;
    if (pane) {
      pane.panels.navigateMobileHost({ area: "panels" });
      region.page.mobileHost.set(mobileHost());
    }
    await region.update({ presentation, layout: openSlot({ columns: [] }, "workspace") });
    const close = closesSlots(region);
    const closing = deferred();
    panel.closeHostedTab.mockImplementation(async () => {
      await closing.promise;
      await changed([]);
    });
    await region.settle();
    closeFocused(region, source);
    if (sessionChanged) {
      const host = mobileHost();
      host.navigate({ area: "panels" });
      await region.update({
        mobileHost: { ...mobileHost(), scopeKey: `${host.scopeKey}:replacement` },
      });
    }
    closing.resolve();
    await panel.closeHostedTab.mock.results[0]!.value;
    await region.settle();
    expect(panel.closeHostedTab).toHaveBeenCalledExactlyOnceWith(firstTab.id);
    if (sessionChanged) {
      expect(mobileHost().open).toBe(true);
      expect(close).not.toHaveBeenCalled();
    } else {
      await eventually(region, () => {
        expect(close).toHaveBeenCalledExactlyOnceWith("workspace");
        expect(region.page.layout().open).toBe(false);
        if (pane) {
          expect(mobileHost().open).toBe(false);
        }
      });
    }
  },
);

it("presents non-browser hosted tabs with their title, status, badge and class", async () => {
  const onActivate = vi.fn();
  const { page, icon } = await mount({
    slot: "terminal",
    tabs: [
      makeTab("shell:1", "zsh", iconData.terminal, {
        title: "main: /workspace",
        statusLabel: "Exited (0)",
        badge: "agent",
        className: "is-exited",
        onActivate,
      }),
    ],
  });
  const tab = page("shell:1");
  expect(tab.getAttribute("title")).toBe("main: /workspace");
  expect(tab.querySelector(".tabstrip-tab__status")?.textContent).toBe("Exited (0)");
  expect(tab.querySelector(".tabstrip-tab__badge")?.textContent).toBe("agent");
  expect(tab.classList.contains("is-exited")).toBe(true);
  tab.click();
  expect(onActivate).toHaveBeenCalledOnce();
  expect(icon("shell:1", "svg")?.childElementCount).toBeGreaterThan(0);
});

it("prefers an explicit favicon over the hostname fetch and fallback icon", async () => {
  const favicon = "data:image/png;base64,eA==";
  const fetchFavicon = vi.fn<LinkFaviconFetcher>().mockResolvedValue(null);
  const { region } = await mount({ tabs: [{ ...secondTab, favicon }], fetchFavicon });
  const icon = region.get("img.tabstrip-tab__favicon");
  expect(icon.getAttribute("src")).toBe(favicon);
  expect(icon.getAttribute("alt")).toBe("");
  expect(icon.closest(".tabstrip-tab__icon")?.querySelector("svg")).toBeNull();
  expect(fetchFavicon).not.toHaveBeenCalled();
});

it("renders a cached favicon after the hostname fetch settles", async () => {
  const fetchFavicon = vi.fn<LinkFaviconFetcher>().mockResolvedValue("blob:header-favicon");
  const { region } = await mount({
    tabs: [{ ...firstTab, url: "https://favicon-ready.example/path" }],
    fetchFavicon,
  });
  await eventually(region, () =>
    expect(region.query("img.tabstrip-tab__favicon")?.getAttribute("src")).toBe(
      "blob:header-favicon",
    ),
  );
});

it("does not take an element that a panel publishes for the data of an icon", async () => {
  const element = document.createElement("span");
  const { page } = await mount({ slot: "terminal", tabs: [makeTab("shell:1", "zsh", element)] });
  expect(page("shell:1").querySelector(".tabstrip-tab__icon svg")).toBeNull();
});

it("keeps remote and native fallback icons when no favicon is available", async () => {
  const fetchFavicon = vi.fn<LinkFaviconFetcher>().mockResolvedValue(null);
  const { region, icon } = await mount({
    tabs: tabs.map((tab) => ({ ...tab, url: "https://favicon-missing.example/" })),
    fetchFavicon,
  });
  await eventually(region, () => expect(fetchFavicon).toHaveBeenCalledOnce());
  expect(region.query("img.tabstrip-tab__favicon")).toBeNull();
  expect(icon(firstTab.id, 'path[d="M2 12h20"]')).not.toBeNull();
  expect(icon(secondTab.id, 'rect[width="20"][height="14"]')).not.toBeNull();
});

async function startCloseAll(removeTab: boolean) {
  const { panel, region, changed } = await mount();
  const confirmation = deferred();
  const finishCloseAll = vi.fn(() => true);
  await region.update({ presentation: "desktop" });
  const close = closesSlots(region);
  region.page.callbacks.update((callbacks) => ({
    ...callbacks,
    newTab: { open: vi.fn(), close: vi.fn(), openPanel: vi.fn(), finishCloseAll },
  }));
  panel.closeHostedTab.mockImplementation(async (id: string) => {
    await confirmation.promise;
    if (removeTab) {
      await changed(panel.hostedTabs.filter((tab) => tab.id !== id));
      return id === firstTab.id ? "verified" : true;
    }
    return false;
  });
  await region.settle();
  region.get('button[aria-label="Panel position"]').click();
  await region.settle();
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((entry) =>
    entry.textContent?.includes("Close all tabs"),
  );
  expect(item).toBeDefined();
  item?.click();
  const newTab = () => region.get<HTMLButtonElement>('button[aria-label="New tab"]');
  await eventually(region, () => {
    expect(panel.closeHostedTab).toHaveBeenCalledOnce();
    expect(newTab().disabled).toBe(true);
  });
  expect(finishCloseAll).not.toHaveBeenCalled();
  return { panel, region, confirmation, finishCloseAll, close, newTab };
}

it("closes hosted resources sequentially while presenting close-all progress", async () => {
  const { panel, region, confirmation, finishCloseAll, close } = await startCloseAll(true);
  confirmation.resolve();
  await eventually(region, () => expect(finishCloseAll).toHaveBeenCalledOnce());
  expect(panel.closeHostedTab.mock.calls).toEqual([[firstTab.id], [secondTab.id]]);
  expect(close).toHaveBeenCalledWith("browser");
});

it("retires close-all feedback on native scope replacement before a held close completes", async () => {
  const { panel, region, confirmation, finishCloseAll, newTab } = await startCloseAll(false);
  await region.update({ panelIdPrefix: "replacement-scope" });
  expect(newTab().disabled).toBe(false);
  expect(finishCloseAll).not.toHaveBeenCalled();
  confirmation.resolve();
  await panel.closeHostedTab.mock.results[0]!.value;
  await region.settle();
  expect(finishCloseAll).not.toHaveBeenCalled();
});
