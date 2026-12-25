import { ChangeDetectionStrategy, Component, input, signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { NgComponentOutlet } from "@angular/common";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { onTestFinished, vi } from "vitest";
import { CatalogMenuState } from "../../catalogs/catalog-menu-state";
import type { CatalogGroupsHost } from "../../catalogs/catalog-groups-host";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { startSidebar } from "../../session-data/testing/sidebar-fixture";
import { SessionList } from "../session-list";

/** Test support only. The session list over the real sidebar state and a scripted gateway. */

prepareJsdomForPopovers();
globalThis.IntersectionObserver ??= class {
  readonly root = null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds = [];
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
};

@Component({
  selector: "test-session-list",
  imports: [NgComponentOutlet],
  template: `<ng-container
    [ngComponentOutlet]="view()"
    [ngComponentOutletInputs]="{ host: host() }"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ListHost {
  readonly view = input.required<Type<unknown>>();
  readonly host = input.required<CatalogGroupsHost>();
}

/** jsdom has no layout: the list is as high as the test says, and every row is on screen. */
function sizeScroller(scroller: HTMLElement, height: number): void {
  for (const name of ["clientHeight", "offsetHeight"]) {
    Object.defineProperty(scroller, name, { value: height, configurable: true });
  }
}

export function createTestMenus() {
  const session = signal<{ session: SidebarRecentSession; trigger: HTMLElement | null } | null>(
    null,
  );
  const group = signal<{ group: string; x: number; y: number; trigger: HTMLElement | null } | null>(
    null,
  );
  const catalogMenu = new CatalogMenuState();
  const openSessionMenu = vi.fn(
    (row: SidebarRecentSession, _x: number, _y: number, trigger: HTMLElement | null) =>
      session.set({ session: row, trigger }),
  );
  const openSessionGroupMenu = vi.fn(
    (name: string, x: number, y: number, trigger: HTMLElement | null) =>
      group.set({ group: name, x, y, trigger }),
  );
  return {
    openSessionMenu,
    openSessionGroupMenu,
    closeSessionMenu: () => session.set(null),
    port: {
      agentMenuPosition: null,
      sessionSortMenuPosition: null,
      get sessionMenu() {
        return session();
      },
      catalogMenu,
      openSessionMenu,
      closeSessionMenu: () => session.set(null),
      closeAgentMenu: () => undefined,
      closePositionedMenu: () => undefined,
      dismissTransientMenus: () => false,
      connect: () => undefined,
      disconnect: () => undefined,
    },
    groupMenu: { group: group.asReadonly(), openSessionGroupMenu },
    catalogView: {
      catalogViewMenuPosition: null,
      openCatalogViewMenu: vi.fn(),
      toggleCatalogViewMenu: vi.fn(),
    },
  };
}

export async function startSessionList(
  options: Parameters<typeof startSidebar>[0] & { height?: number; view?: Type<unknown> } = {},
) {
  const menus = createTestMenus();
  const { height = 4_000, view = SessionList, ...sidebarOptions } = options;
  const harness = await startSidebar({
    ...sidebarOptions,
    owner: { ...sidebarOptions.owner, menus: menus.port },
  });
  const { sidebar } = harness;
  const host: CatalogGroupsHost = {
    ...sidebar,
    groupMenu: menus.groupMenu,
    menus: menus.catalogView,
  };
  const scroller = document.createElement("div");
  sizeScroller(scroller, height);
  const content = scroller.appendChild(document.createElement("div"));
  harness.element.append(scroller);
  // No chat page is open that background reads would wait for.
  harness.context.connectionBootstrap.setForegroundRoute(null);
  const disconnect = [
    sidebar.scroll.connectScroller(scroller),
    sidebar.scroll.connectContent(content),
  ];
  const fixture = TestBed.createComponent(ListHost);
  fixture.componentRef.setInput("view", view);
  fixture.componentRef.setInput("host", host);
  content.append(fixture.nativeElement);
  // TestBed takes the elements of earlier components out of the document.
  document.body.append(harness.element);
  fixture.autoDetectChanges();
  onTestFinished(() => disconnect.forEach((stop) => stop()));
  await harness.settle();
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    content.querySelector<T>(selector);
  return {
    ...harness,
    host,
    menus,
    scroller,
    content,
    find,
    all: (selector: string) => [...content.querySelectorAll<HTMLElement>(selector)],
    /** The row of a session, by the short key of `row()`. */
    rowOf: (key: string) => find(`[data-session-key="agent:main:${key}"]`),
    link: (key: string) =>
      find<HTMLAnchorElement>(
        `[data-session-key="agent:main:${key}"] .sidebar-recent-session__link`,
      ),
    /** Labels on screen by section id. */
    shown: (): Record<string, string[]> =>
      Object.fromEntries(
        [...content.querySelectorAll("[data-session-section]")].map((section) => [
          section.getAttribute("data-session-section") ?? "",
          [...section.querySelectorAll(".sidebar-recent-session__name")].map(
            (name) => name.textContent?.trim() ?? "",
          ),
        ]),
      ),
  };
}

export type SessionListHarness = Awaited<ReturnType<typeof startSessionList>>;

export const press = (key: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
