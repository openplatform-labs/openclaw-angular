import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { SHELL_NAV_DRAWER_TOGGLE_EVENT } from "@ui/components/command-palette-contract.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { AppTopbar } from "./app-topbar";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

@Component({
  imports: [AppTopbar],
  template: `
    <openclaw-app-topbar
      [navDrawerOpen]="open()"
      [gatewayStatus]="status()"
      [floating]="floating()"
      [navigationLocked]="locked()"
      [onBack]="onBack()"
      [pageTitle]="'Usage'"
      [registerPageActions]="register"
      (openPalette)="openPalette()"
    >
      <a class="header-new-session" href="/new">New</a>
    </openclaw-app-topbar>
  `,
})
class TestHeader {
  readonly open = signal(false);
  readonly status = signal<GatewayStatusProps | null>(null);
  readonly floating = signal(false);
  readonly locked = signal(false);
  readonly onBack = signal<(() => void) | undefined>(undefined);
  readonly release = vi.fn();
  readonly register = vi.fn((_slot: HTMLElement) => this.release);
  readonly openPalette = vi.fn();
}

function mount() {
  const fixture = TestBed.createComponent(TestHeader);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => element.remove());
  fixture.detectChanges();
  const get = (selector: string) => {
    const found = element.querySelector<HTMLElement>(selector);
    if (!found) {
      throw new Error(`Nothing matches ${selector}.`);
    }
    return found;
  };
  return { fixture, element, header: fixture.componentInstance, get };
}

it("asks the shell for the navigation, with the button that gets the focus back", () => {
  const { fixture, header, get } = mount();
  const button = get(".mobile-nav-toggle");
  expect(button.getAttribute("aria-label")).toBe("Expand sidebar");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  const toggled = vi.fn();
  window.addEventListener(SHELL_NAV_DRAWER_TOGGLE_EVENT, toggled);
  onTestFinished(() => window.removeEventListener(SHELL_NAV_DRAWER_TOGGLE_EVENT, toggled));
  button.click();
  expect(toggled.mock.lastCall?.[0]).toMatchObject({ detail: { trigger: button } });
  header.open.set(true);
  fixture.detectChanges();
  expect(button.getAttribute("aria-label")).toBe("Collapse sidebar");
  expect(button.getAttribute("aria-expanded")).toBe("true");
});

it("opens the search and holds the new session action", () => {
  const { header, get } = mount();
  get(".topbar-search").click();
  expect(header.openPalette).toHaveBeenCalledOnce();
  expect(get(".topnav-shell__actions > .header-new-session")).toBeInstanceOf(HTMLElement);
});

it("shows the state of the connection in the fixed header", () => {
  const { fixture, element, header, get } = mount();
  expect(element.querySelector(".mobile-connection-status")).toBeNull();
  header.status.set({ kind: "reconnecting" });
  fixture.detectChanges();
  expect(get(".mobile-connection-status").textContent).toContain("Reconnecting");
  expect(get(".mobile-nav-toggle").dataset["connectionStatus"]).toBe("reconnecting");
  header.status.set({ kind: "connected" });
  fixture.detectChanges();
  expect(element.querySelector(".mobile-connection-status")).toBeNull();
});

it("shows the title and the actions of the page when it floats, and its way back", () => {
  const { fixture, element, header, get } = mount();
  header.floating.set(true);
  fixture.detectChanges();
  expect(get(".topbar-page-title").textContent).toBe("Usage");
  expect(element.querySelector(".topbar-brand")).toBeNull();
  expect(header.register).toHaveBeenCalledExactlyOnceWith(get(".topnav-shell__page-actions"));
  const back = vi.fn();
  header.onBack.set(back);
  fixture.detectChanges();
  expect(element.querySelector("[appMobileNavToggle]")).toBeNull();
  get(".topbar-back").click();
  expect(back).toHaveBeenCalledOnce();
  header.floating.set(false);
  fixture.detectChanges();
  expect(header.release).toHaveBeenCalledOnce();
});

it("names only the product while the first connection is made", () => {
  const { fixture, element, header, get } = mount();
  header.floating.set(true);
  header.locked.set(true);
  fixture.detectChanges();
  expect(get(".topbar--navigation-locked .topbar-connection-brand svg")).toBeInstanceOf(SVGElement);
  expect(element.querySelector(".topbar-page-title")).toBeNull();
});

it("repeats a lost connection under a floating header, where it can be tried again", () => {
  const { fixture, element, header, get } = mount();
  const onRetry = vi.fn();
  header.floating.set(true);
  header.status.set({ kind: "offline", onRetry });
  fixture.detectChanges();
  expect(element.querySelector(".mobile-connection-status")).toBeNull();
  get("app-mobile-header-notice button").click();
  expect(onRetry).toHaveBeenCalledOnce();
});
