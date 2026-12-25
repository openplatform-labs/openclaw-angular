import { Component, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { startNativeLinkRouting } from "@ui/app/native-link-routing.ts";
import {
  BROWSER_PANEL_TOGGLE_EVENT,
  type BrowserPanelToggleDetail,
} from "@ui/components/panel-toggle-contract.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ConnectingSplash } from "../../shared/ui/loading-state";
import { provideNativeLinkMenu } from "../sidebar/frame/native-link-menu";

/** The tests of ui/src/app/native-link-routing.test.ts and native-window-drag.test.ts with a view. */
prepareJsdomForPopovers();
prepareJsdomForCarbon();

const MENU = "openclaw-native-link-menu";
const REPORT = "https://example.com/report";
const inPanel = (url: string) => ({ open: true, url, native: true });
const outside = (url: string) => ({ type: "open-link", url, target: "external" });

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [provideNativeLinkMenu()] });
  // Runs the initializer.
  TestBed.inject(EnvironmentInjector);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function installBridge(options: Parameters<typeof startNativeLinkRouting>[0] = {}) {
  const messages: unknown[] = [];
  const postMessage = vi.fn((message: unknown) => messages.push(message));
  vi.stubGlobal("webkit", {
    messageHandlers: { openclawLink: { postMessage }, openclawBrowser: { postMessage: vi.fn() } },
  });
  const panel: BrowserPanelToggleDetail[] = [];
  onTestFinished(
    listen(window, BROWSER_PANEL_TOGGLE_EVENT, (event: Event) =>
      panel.push((event as CustomEvent<BrowserPanelToggleDetail>).detail),
    ),
  );
  const routing = startNativeLinkRouting(options);
  onTestFinished(() => routing.dispose());
  return { messages, panel };
}

function appendLink(href: string, parent: Element = document.body) {
  const anchor = Object.assign(document.createElement("a"), { href, textContent: href });
  parent.append(anchor);
  return anchor;
}

function rightClick(anchor: HTMLAnchorElement) {
  const event = new MouseEvent("contextmenu", {
    bubbles: true,
    button: 2,
    cancelable: true,
    clientX: 120,
    clientY: 140,
    composed: true,
  });
  anchor.dispatchEvent(event);
  return event;
}

const menuOf = () => document.querySelector<HTMLElement>(MENU);
const items = () => [...document.querySelectorAll<HTMLElement>(`${MENU} [role="menuitem"]`)];

async function openMenu(anchor: HTMLAnchorElement) {
  expect(rightClick(anchor).defaultPrevented).toBe(true);
  await vi.waitFor(() => expect(document.activeElement).toBe(items()[0]));
  return menuOf()!;
}

async function choose(label: string) {
  items()
    .find((item) => item.textContent.includes(label))!
    .click();
  await vi.waitFor(() => expect(menuOf()).toBeNull());
}

it("offers the panel, the default browser and copying for an external link", async () => {
  const bridge = installBridge();
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const url = `${REPORT}?q=1`;
  const anchor = appendLink(url);
  await openMenu(anchor);
  expect(
    ["Open in browser panel", "Open in default browser", "Copy link"].map((label, index) =>
      items()[index]?.textContent.includes(label),
    ),
  ).toEqual([true, true, true]);
  await choose("Open in default browser");
  expect(bridge.messages).toEqual([outside(url)]);

  await openMenu(anchor);
  await choose("Open in browser panel");
  expect(bridge.panel).toEqual([inPanel(url)]);
  expect(bridge.messages).toHaveLength(1);

  await openMenu(anchor);
  await choose("Copy link");
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
});

it("opens the link outside while the panel has no place, and in the panel afterwards", async () => {
  let available = false;
  const bridge = installBridge({ canPresentBrowserPanel: () => available });
  const anchor = appendLink(REPORT);
  for (available of [false, true]) {
    await openMenu(anchor);
    await choose("Open in browser panel");
    expect(bridge.messages).toEqual([outside(REPORT)]);
    expect(bridge.panel).toEqual(available ? [inPanel(REPORT)] : []);
  }
});

it("shows only the menu of the latest right click", async () => {
  installBridge();
  const first = await openMenu(appendLink("https://example.com/first"));
  const latest = appendLink("https://example.com/latest");
  const second = await openMenu(latest);
  expect(first.isConnected).toBe(false);
  expect([...document.querySelectorAll(MENU)]).toEqual([second]);

  rightClick(appendLink("https://example.com/third"));
  rightClick(latest);
  await vi.waitFor(() => expect(document.activeElement).toBe(items()[0]));
  expect(document.querySelectorAll(MENU)).toHaveLength(1);
});

it("mounts the menu inside an open dialog", async () => {
  installBridge();
  const dialog = document.body.appendChild(document.createElement("dialog"));
  dialog.setAttribute("open", "");
  const menu = await openMenu(appendLink("https://example.com/dialog-link", dialog));
  expect(dialog.contains(menu)).toBe(true);
});

@Component({
  imports: [ModalDialog],
  template: `
    <openclaw-modal-dialog label="A question">
      <a href="https://example.com/modal-link">Read more</a>
    </openclaw-modal-dialog>
  `,
})
class ModalPage {}

it("mounts the menu inside an open modal", async () => {
  onTestFinished(installDialogPolyfill());
  installBridge();
  const page = TestBed.createComponent(ModalPage);
  document.body.append(page.nativeElement as HTMLElement);
  await page.whenStable();
  const anchor = document.querySelector<HTMLAnchorElement>("openclaw-modal-dialog a")!;
  const menu = await openMenu(anchor);
  expect(menu.closest("dialog")?.open).toBe(true);
});

it("moves the window by the splash, but not by its status", async () => {
  const postMessage = vi.fn();
  vi.stubGlobal("webkit", { messageHandlers: { openclawWindowDrag: { postMessage } } });
  const splash = TestBed.createComponent(ConnectingSplash);
  splash.componentRef.setInput("status", "Connecting to Gateway");
  await splash.whenStable();
  const root = splash.nativeElement as HTMLElement;
  const press = (selector: string) => {
    const event = new MouseEvent("mousedown", { bubbles: true, button: 0, cancelable: true });
    root.querySelector(selector)!.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(press(".main")).toBe(true);
  expect(postMessage).toHaveBeenLastCalledWith({ type: "window-drag" });
  expect(press(".status")).toBe(false);
  expect(postMessage).toHaveBeenCalledOnce();
});
