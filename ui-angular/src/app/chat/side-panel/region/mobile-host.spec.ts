import { openSidebarNewTab, openSlot } from "@ui/pages/chat/sidebar-layout.ts";
import { describe, expect, it, vi } from "vitest";
import type { PaneMobileHost } from "../../contracts";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { element, mountRegion, panelContent } from "./testing/region-fixture";

prepareJsdomForPopovers();

function mobileHost(changes: Partial<PaneMobileHost> = {}) {
  const actions = {
    close: vi.fn(),
    back: vi.fn(),
    navigate: vi.fn(),
    toggleExpanded: vi.fn(),
    resize: vi.fn(),
    setDetailsMount: vi.fn(),
  };
  // SAFETY: what the sheet reads.
  const host = {
    open: true,
    exiting: false,
    suspended: false,
    mode: "dock",
    reservedHeight: 0,
    scopeKey: "main",
    destination: { area: "panels" },
    ...actions,
    ...changes,
  } as unknown as PaneMobileHost;
  return { host, ...actions };
}

const page = (changes: object = {}) => ({
  key: "notes",
  title: "Notes",
  view: panelContent(element("<p data-page>Notes page</p>")),
  ...changes,
});

const mountSheet = async (host: PaneMobileHost, layout = openSlot({ columns: [] }, "detail")) =>
  mountRegion({ layout, mobileHost: host, presentation: "mobile", narrow: true });

describe("the sheet of a phone", () => {
  it("switches between details and panels", async () => {
    const { host, navigate, close } = mobileHost();
    const region = await mountSheet(host);
    const sheet = region.get(".chat-mobile-host");
    expect(sheet.hidden).toBe(false);
    expect(sheet.getAttribute("aria-label")).toBe("Panels");
    const [details, panels] = region.all(".chat-mobile-host__segments button");
    expect(details?.getAttribute("aria-pressed")).toBe("false");
    expect(panels?.getAttribute("aria-pressed")).toBe("true");
    details?.click();
    expect(navigate).toHaveBeenCalledWith({ area: "details" });
    region.get('.chat-mobile-host__header button[aria-label="Close"]').click();
    expect(close).toHaveBeenCalledOnce();
    expect(region.query(".sidebar-column__divider")).toBeNull();
  });

  it("gives the details their place in the sheet, and takes it back", async () => {
    const { host, setDetailsMount } = mobileHost({ destination: { area: "details" } });
    const region = await mountSheet(host);
    expect(setDetailsMount).toHaveBeenLastCalledWith(region.get(".chat-mobile-host__details"));
    expect(region.get(".chat-mobile-host__details").hidden).toBe(false);
    expect(region.get(".chat-mobile-host__panels").hidden).toBe(true);
    await region.update({ mobileHost: undefined });
    expect(setDetailsMount).toHaveBeenLastCalledWith(null);
  });

  it("shows a page over the panels, and the way back", async () => {
    const { host, back } = mobileHost({
      destination: { area: "panels", page: page(), backTo: { area: "panels" } },
    });
    const region = await mountSheet(host);
    expect(region.get(".chat-mobile-host__page [data-page]").textContent).toBe("Notes page");
    expect(region.get(".chat-mobile-host__title").textContent?.trim()).toBe("Notes");
    expect(region.get(".chat-mobile-host__panels").hidden).toBe(true);
    region.get('.chat-mobile-host__header button[aria-label="Back"]').click();
    expect(back).toHaveBeenCalledOnce();

    await region.update({ mobileHost: { ...host, destination: { area: "panels" } } });
    expect(region.query(".chat-mobile-host__page")).toBeNull();
    expect(region.get(".chat-mobile-host__panels").hidden).toBe(false);
    expect(
      region.get<HTMLElement>(".chat-mobile-host").style.getPropertyValue("--mobile-push"),
    ).toBe("-1");
  });

  it("offers the panels while none is open", async () => {
    const { host } = mobileHost();
    const region = await mountSheet(host, openSidebarNewTab({ columns: [] }));
    const review = region
      .all<HTMLButtonElement>(".chat-panel-launcher-mobile__option")
      .find((option) => option.textContent?.includes("Review"));
    expect(review?.disabled).toBe(false);
    review?.click();
    expect(region.callbacks().openSlot).toHaveBeenCalledExactlyOnceWith("detail");
  });

  it("gives the focus to the tab that opens, because its button goes away", async () => {
    const { host } = mobileHost();
    const layout = openSlot({ columns: [] }, "detail");
    const region = await mountSheet(host, layout);
    const opened: Promise<void>[] = [];
    const open = () => void opened.push(region.update({ layout: openSidebarNewTab(layout) }));
    const newTab = { open, close: vi.fn(), openPanel: vi.fn(), finishCloseAll: () => false };
    await region.update({ callbacks: { ...region.callbacks(), newTab } });
    const button = region.get(".tabstrip-new");
    button.focus();
    button.click();
    await Promise.all(opened);
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain("New tab"));
    expect(button.isConnected).toBe(false);
    expect(document.activeElement?.getAttribute("role")).toBe("tab");

    newTab.openPanel.mockImplementation(() => void opened.push(region.update({ layout })));
    const option = region
      .all(".chat-panel-launcher-mobile__option")
      .find((candidate) => candidate.textContent?.includes("Review"));
    option?.focus();
    option?.click();
    await Promise.all(opened);
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain("Review"));
    expect(option?.isConnected).toBe(false);
    expect(document.activeElement?.getAttribute("role")).toBe("tab");
  });

  it("closes with a tap on the backdrop that began there", async () => {
    const { host, close } = mobileHost({ mode: "expanded" });
    const region = await mountSheet(host);
    const backdrop = region.get(".chat-mobile-host__backdrop");
    expect(backdrop.hidden).toBe(false);
    backdrop.click();
    expect(close).not.toHaveBeenCalled();
    backdrop.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 3, bubbles: true }));
    backdrop.dispatchEvent(new PointerEvent("pointerup", { pointerId: 3, bubbles: true }));
    backdrop.click();
    expect(close).toHaveBeenCalledOnce();
  });

  it("closes with Escape inside, unless a character is composed or another part took it", async () => {
    const { host, close } = mobileHost();
    const region = await mountSheet(host);
    const press = (target: HTMLElement, init: KeyboardEventInit = {}) =>
      target.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init }),
      );
    press(region.get("[data-primary]"));
    press(region.get(".chat-mobile-host__header"), { isComposing: true });
    expect(close).not.toHaveBeenCalled();
    press(region.get(".chat-mobile-host__header"));
    expect(close).toHaveBeenCalledOnce();
  });

  it("grows when a text field in it gets the focus", async () => {
    const { host, toggleExpanded } = mobileHost();
    const region = await mountSheet(host);
    await region.mountPanel(
      "detail",
      element('<div><input type="checkbox" /><textarea></textarea></div>'),
    );
    region.get('input[type="checkbox"]').focus();
    expect(toggleExpanded).not.toHaveBeenCalled();
    region.get("textarea").focus();
    expect(toggleExpanded).toHaveBeenCalledExactlyOnceWith(expect.any(Number));
  });

  it("marks what scrolls, for its scroll bar", async () => {
    const { host } = mobileHost({ destination: { area: "panels", page: page() } });
    const region = await mountSheet(host);
    const port = region.get(".chat-mobile-host__page");
    port.dispatchEvent(new Event("scroll"));
    expect(port.hasAttribute("data-mobile-scrolling")).toBe(true);
    port.dispatchEvent(new Event("scrollend"));
    expect(port.hasAttribute("data-mobile-scrolling")).toBe(false);
  });

  it("stays mounted, hidden and without focus while it is closed", async () => {
    const { host } = mobileHost({ open: false });
    const region = await mountSheet(host);
    const sheet = region.get(".chat-mobile-host");
    expect(sheet.hidden).toBe(true);
    expect(sheet.inert).toBe(true);
    expect(region.query('[data-panel="detail"]')).not.toBeNull();
    expect(region.shell().hasAttribute("data-mobile-open")).toBe(false);
  });
});
