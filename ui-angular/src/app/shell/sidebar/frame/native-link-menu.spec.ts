import { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { startNativeLinkRouting } from "@ui/app/native-link-routing.ts";
import { BROWSER_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { i18n } from "@ui/i18n/index.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { provideNativeLinkMenu } from "./native-link-menu";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

const postMessage = vi.fn();
const TAG = "openclaw-native-link-menu";

beforeEach(() => {
  vi.stubGlobal("webkit", { messageHandlers: { openclawLink: { postMessage } } });
  TestBed.configureTestingModule({ providers: [provideNativeLinkMenu()] });
  // Runs the initializer.
  TestBed.inject(EnvironmentInjector);
  const routing = startNativeLinkRouting();
  onTestFinished(() => routing.dispose());
});

afterEach(() => {
  document.body.replaceChildren();
  postMessage.mockClear();
  vi.unstubAllGlobals();
});

async function openMenu() {
  const anchor = document.createElement("a");
  anchor.href = "https://example.com/report";
  document.body.append(anchor);
  anchor.focus();
  anchor.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 30,
      clientY: 40,
      composed: true,
    }),
  );
  await vi.waitFor(() => expect(document.querySelector(TAG)).not.toBeNull());
  const menu = document.querySelector<HTMLElement>(TAG);
  await vi.waitFor(() => expect(menu?.querySelectorAll("[role=menuitem]")).toHaveLength(3));
  const items = () => [...(menu?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
  await vi.waitFor(() => expect(document.activeElement).toBe(items()[0]));
  return { anchor, menu, items };
}

function press(target: HTMLElement, key: string, code?: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

it.each([
  ["s", "KeyS", 1, 0],
  ["b", "KeyB", 0, 1],
])("runs the action of the key %s and goes away", async (key, code, inline, external) => {
  const openInline = vi.fn();
  onTestFinished(listen(window, BROWSER_PANEL_TOGGLE_EVENT, openInline));
  const { items } = await openMenu();
  press(items()[0] ?? document.body, key, code);
  await vi.waitFor(() => expect(document.querySelector(TAG)).toBeNull());
  expect(openInline).toHaveBeenCalledTimes(inline);
  expect(postMessage).toHaveBeenCalledTimes(external);
  const url = "https://example.com/report";
  expect(external ? postMessage.mock.lastCall?.[0] : openInline.mock.lastCall?.[0].detail).toEqual(
    external ? { type: "open-link", target: "external", url } : { open: true, url },
  );
});

it("closes with Escape and gives the focus back to the link", async () => {
  const { anchor, items } = await openMenu();
  expect(press(items()[0] ?? document.body, "Escape").defaultPrevented).toBe(true);
  await vi.waitFor(() => expect(document.querySelector(TAG)).toBeNull());
  expect(document.activeElement).toBe(anchor);
  expect(postMessage).not.toHaveBeenCalled();
});

it("follows the language while it is open", async () => {
  onTestFinished(() => i18n.setLocale("en"));
  const { menu, items } = await openMenu();
  await i18n.setLocale("de");
  await vi.waitFor(() =>
    expect(menu?.querySelector("[role=menu]")?.getAttribute("aria-label")).toBe(
      i18n.t("nativeLinkMenu.label"),
    ),
  );
  expect(items().at(-1)?.textContent).toContain(i18n.t("nativeLinkMenu.copy"));
});
