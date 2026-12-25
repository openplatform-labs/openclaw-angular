import { signal } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { REGISTER_PANEL_HOST } from "../../chat/side-panel/region/panel-host";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { createBareContext } from "../terminal/testing/bare-context";
import type { BrowserPanelElement } from "./browser-panel";
import {
  createBrowserGateway,
  forgetPanels,
  mountPanel,
  PAGE_URL,
  settled,
  stubPictures,
} from "./testing/mount-panel";

// The tests of ui/src run against the same components: testing/source-tests.config.mjs.

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(forgetPanels);
beforeEach(stubPictures);

const label = (element: Element | null) => element?.getAttribute("aria-label");
const shown = { embedded: true, presented: true };

describe("a dock", () => {
  it("shows nothing and asks for nothing until it opens", async () => {
    const { element, find, gateway } = mountPanel();
    await settled();
    expect(find(".bp")).toBeNull();
    expect(gateway.request).not.toHaveBeenCalled();
    expect(element.hasAttribute("embedded")).toBe(false);
    expect(element.hasAttribute("data-sidebar-panel-host")).toBe(false);
    expect(element.hasAttribute("data-chat-autotype-exempt")).toBe(true);
  });

  it("has a name, tabs that name the page, and a handle for its size", async () => {
    const { element, find, page } = mountPanel();
    await settled();
    element.toggle();
    await page();
    const panel = find("app-dock-panel.bp")!;
    expect(label(panel)).toBe("Browser");
    const tab = find('[role="tab"]')!;
    const viewport = find(".bp-viewport")!;
    expect(viewport.getAttribute("role")).toBe("tabpanel");
    expect(tab.getAttribute("aria-controls")).toBe(viewport.id);
    expect(viewport.getAttribute("aria-labelledby")).toBe(tab.id);
    expect(label(find('[role="separator"]'))).toBe("Resize browser panel");
  });

  it("keeps the page while it changes its side, and hides", async () => {
    const { button, element, find, page } = mountPanel();
    await settled();
    element.toggle();
    await page();
    const picture = find(".bp-shot");
    const [first, second] = find(".bp--right")
      ? (["bottom", "right"] as const)
      : (["right", "bottom"] as const);
    for (const side of [first, second]) {
      button(`Dock to ${side}`).click();
      await settled();
      expect(find(`.bp--${side}`)).not.toBeNull();
      expect(find(".bp-shot")).toBe(picture);
    }
    button("Close browser panel").click();
    await settled();
    expect(find(".bp")).toBeNull();
    expect(element.browserPanelIsOpen()).toBe(false);
  });
});

describe("an embedded panel", () => {
  it("registers with the region, and tells who shows it when it works", async () => {
    const register = vi.fn((_element: HTMLElement) => () => {});
    const release = vi.fn();
    const mounted = vi.fn((_element: BrowserPanelElement) => release);
    const { element, destroy } = mountPanel(shown, {
      mounted,
      providers: [{ provide: REGISTER_PANEL_HOST, useValue: register }],
    });
    await vi.waitFor(() => expect(mounted).toHaveBeenCalledExactlyOnceWith(element));
    expect(register).toHaveBeenCalledExactlyOnceWith(element);
    expect(element.getAttribute("embedded")).toBe("");
    expect(element.getAttribute("data-sidebar-panel-host")).toBe("");
    destroy();
    expect(release).toHaveBeenCalledOnce();
  });

  it("follows the signals behind its inputs", async () => {
    const available = signal(false);
    const { find, page } = mountPanel({
      ...shown,
      get available() {
        return available();
      },
    });
    await settled();
    expect(find(".bp")).toBeNull();
    available.set(true);
    await page();
    available.set(false);
    await settled();
    expect(find(".bp")).toBeNull();
  });

  it("waits with a placeholder, and names the shared browser when it has no page", async () => {
    const tabs = Promise.withResolvers<unknown>();
    const gateway = createBrowserGateway({ "/tabs": () => tabs.promise });
    const { find } = mountPanel(shown, { gateway });
    await vi.waitFor(() => expect(find("app-panel-loading-skeleton")).not.toBeNull());
    expect(find(".bp-viewport")!.getAttribute("aria-busy")).toBe("true");
    tabs.resolve({ running: true, tabs: [] });
    await vi.waitFor(() => expect(find("app-panel-empty-state")).not.toBeNull());
    expect(find("app-panel-loading-skeleton")).toBeNull();
    expect(find(".bp-viewport")!.getAttribute("aria-busy")).toBe("false");
  });

  it("names the agent of the pane, also after its name changes", async () => {
    let name = "Sardine";
    let changed = () => {};
    const agents = {
      subscribe: (listener: () => void) => {
        changed = listener;
        return () => {};
      },
      get state() {
        return { agentsList: { agents: [{ id: "writer", name }] } };
      },
    };
    const agentId = signal<string | null>("writer");
    const { element, find } = mountPanel(
      {
        ...shown,
        get agentId() {
          return agentId();
        },
      },
      {
        gateway: createBrowserGateway({ "/tabs": () => ({ running: true, tabs: [] }) }),
        providers: [
          { provide: APPLICATION_CONTEXT, useFactory: () => createBareContext({ agents }) },
        ],
      },
    );
    const says = (agent: string) =>
      vi.waitFor(() =>
        expect(find("app-panel-empty-state")?.textContent).toContain(
          `A shared browser for you and ${agent}.`,
        ),
      );
    await says("Sardine");
    name = "Scout";
    changed();
    await says("Scout");
    agentId.set(null);
    await says("the agent");
    expect(element.isConnected).toBe(true);
  });

  it("shows why it could not load, with a way to try again", async () => {
    let fails = true;
    const gateway = createBrowserGateway({
      "/tabs": () => {
        if (fails) {
          throw new Error("Synthetic failure");
        }
        return { running: true, tabs: [{ tabId: "a", targetId: "raw-page", url: PAGE_URL }] };
      },
    });
    const { button, find, page } = mountPanel(shown, { gateway });
    await vi.waitFor(() => expect(find("app-panel-empty-state details")).not.toBeNull());
    expect(find("app-panel-empty-state")!.textContent).toContain("Couldn’t load the browser view");
    expect(find(".bp-note")).toBeNull();
    fails = false;
    button("Refresh").click();
    await page();
    expect(find("app-panel-empty-state")).toBeNull();
  });

  it("draws the title of a page as text", async () => {
    const title = '<img src="x" onerror="alert(1)">';
    const gateway = createBrowserGateway({
      "/tabs": () => ({
        running: true,
        tabs: [{ tabId: "a", targetId: "raw-page", title, url: PAGE_URL }],
      }),
      "/act": () => ({ result: { cssWidth: 100, cssHeight: 100, title, url: PAGE_URL } }),
    });
    const { find, page } = mountPanel(shown, { gateway });
    await page();
    expect(find('[role="tab"]')!.textContent).toContain(title);
    expect(find('img[src="x"]')).toBeNull();
    expect(find(".bp-shot")!.getAttribute("alt")).toBe(title);
  });
});
