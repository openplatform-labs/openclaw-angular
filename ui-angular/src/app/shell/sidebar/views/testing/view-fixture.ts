import type { Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { onTestFinished, vi } from "vitest";
import { mockDocumentVisibility } from "../../../../core/adapters/testing/gateway-fixture";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { SIDEBAR_HOST, type SidebarHost } from "../../frame/sidebar-context";
import { createSidebarNavigation } from "../../frame/sidebar-navigation";
import { startSidebar } from "../../session-data/testing/sidebar-fixture";
import type { SidebarSessions } from "../../session-data/sidebar-sessions";
import { createTestMenus } from "../../sessions/testing/session-list-fixture";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

/** Test support only. One view over the real sidebar state and a scripted gateway. */
export async function startView(
  view: Type<unknown>,
  options: Parameters<typeof startSidebar>[0] & {
    /** Runs before the view exists. */
    prepare?: (context: ApplicationContext) => void;
  } = {},
  inputs: Record<string, unknown> = {},
) {
  // The document of jsdom is never visible on its own.
  const setVisibility = mockDocumentVisibility();
  const onNavigate = vi.fn();
  let host: ReturnType<typeof createHost> | undefined;
  const menus = createTestMenus();
  const harness = await startSidebar({
    ...options,
    inputs: { onNavigate, ...options.inputs },
    owner: { ...options.owner, menus: menus.port },
    before: () => {
      TestBed.configureTestingModule({
        providers: [{ provide: SIDEBAR_HOST, useFactory: () => host }],
      });
      options.before?.();
    },
  });
  const { sidebar } = harness;
  const { navigationView } = options.inputs ?? {};
  if (navigationView) {
    // The first page chose its own view.
    harness.inputs.update((current) => ({ ...current, navigationView: undefined }));
    await harness.settle();
    harness.inputs.update((current) => ({ ...current, navigationView }));
  }
  options.prepare?.(harness.context);
  host = createHost(sidebar, menus);
  const fixture = TestBed.createComponent(view);
  Object.entries({ ...inputs, host }).forEach(([name, value]) =>
    fixture.componentRef.setInput(name, value),
  );

  const scroller = document.createElement("div");
  const content = scroller.appendChild(document.createElement("div"));
  // jsdom has no layout. Every row is on screen.
  Object.defineProperty(scroller, "clientHeight", { value: 4_000 });
  Object.defineProperty(scroller, "offsetHeight", { value: 4_000 });
  content.append(fixture.nativeElement);
  document.body.append(scroller);
  const disconnect = [
    sidebar.scroll.connectScroller(scroller),
    sidebar.scroll.connectContent(content),
  ];
  onTestFinished(() => {
    disconnect.forEach((stop) => stop());
    scroller.remove();
  });
  fixture.autoDetectChanges();
  await harness.settle();
  const all = <T extends HTMLElement = HTMLElement>(selector: string) => [
    ...content.querySelectorAll<T>(selector),
  ];
  return {
    ...harness,
    all,
    content,
    fixture,
    menus,
    onNavigate,
    setVisibility,
    find: <T extends HTMLElement = HTMLElement>(selector: string) => {
      const [found, ...rest] = all<T>(selector);
      if (!found || rest.length > 0) {
        throw new Error(`${rest.length + (found ? 1 : 0)} elements match ${selector}`);
      }
      return found;
    },
    texts: (selector: string) => all(selector).map((element) => element.textContent?.trim()),
    /** Waits for the view to say so. */
    until: (check: () => void) =>
      vi.waitFor(() => {
        TestBed.tick();
        check();
      }),
  };
}

function createHost(sidebar: SidebarSessions, menus: ReturnType<typeof createTestMenus>) {
  return {
    ...sidebar,
    groupMenu: menus.groupMenu,
    menus: menus.catalogView,
    navigation: TestBed.runInInjectionContext(() => createSidebarNavigation(sidebar)),
  } satisfies Partial<Record<keyof SidebarHost, unknown>>;
}

/** The rows of the open menu, by the id of each. */
export function openMenu(): Map<string, HTMLElement> {
  const panel = [...document.querySelectorAll<HTMLElement>('[role="menu"]')].find(
    (menu) => menu.querySelector("[data-value]") && menu.matches(":popover-open"),
  );
  return new Map(
    [...(panel?.querySelectorAll<HTMLElement>("[data-value]") ?? [])].map((item) => [
      item.dataset["value"] ?? "",
      item,
    ]),
  );
}
