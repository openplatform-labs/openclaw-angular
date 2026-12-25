import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { BROWSER_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { mountFrame } from "../../shell/frame/testing/frame-fixture";
import { ShellBrowser } from "./shell-browser";
import { createBrowserGateway, forgetPanels, stubPictures } from "./testing/mount-panel";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(forgetPanels);

async function mountShellBrowser(path = "/usage", { open = false } = {}) {
  onTestFinished(installDialogPolyfill());
  stubPictures();
  const { request } = createBrowserGateway();
  const page = await mountFrame(path, {
    prepare: () => {
      if (open) {
        localStorage.setItem(
          "openclaw.browser.panel.v1",
          JSON.stringify({ open: true, dock: "right", height: 420, width: 560 }),
        );
      }
    },
    handlers: {
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main" }],
      }),
      "browser.request": (params) => request("browser.request", params),
    },
  });
  await page.connect();
  const injector = createEnvironmentInjector(
    [{ provide: ShellFrame, useValue: page.frame }],
    TestBed.inject(EnvironmentInjector),
  );
  const browser = createComponent(ShellBrowser, { environmentInjector: injector });
  const host: HTMLElement = browser.location.nativeElement;
  page.frame.element.append(host);
  TestBed.inject(ApplicationRef).attachView(browser.hostView);
  onTestFinished(() => {
    browser.destroy();
    injector.destroy();
  });
  await page.fixture.whenStable();
  return { ...page, host, request };
}

it("loads the dock for the first action, which then opens it", async () => {
  const { frame, host, request } = await mountShellBrowser();
  expect(host.querySelector("openclaw-browser-panel")).toBeNull();
  expect(request).not.toHaveBeenCalled();
  window.dispatchEvent(new CustomEvent(BROWSER_PANEL_TOGGLE_EVENT));
  await vi.waitFor(
    () => expect(host.querySelector("openclaw-browser-panel .bp")).not.toBeNull(),
    10_000,
  );
  expect(frame.elements.browserPanel).toBe(host.querySelector("openclaw-browser-panel"));
  expect(frame.pendingShellAction).toBeNull();
  expect(host.querySelector("openclaw-modal-dialog")).toBeNull();
  expect(host.hasAttribute("inert")).toBe(false);
  window.dispatchEvent(new CustomEvent(BROWSER_PANEL_TOGGLE_EVENT));
  await vi.waitFor(() => expect(host.querySelector(".bp")).toBeNull());
});

it("comes back open after a reload", async () => {
  const { host } = await mountShellBrowser("/usage", { open: true });
  await vi.waitFor(() => expect(host.querySelector(".bp--right")).not.toBeNull(), 10_000);
});

it("leaves the room to the browser of a chat", async () => {
  const { host } = await mountShellBrowser("/chat", { open: true });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(host.querySelector("openclaw-browser-panel")).toBeNull();
});
