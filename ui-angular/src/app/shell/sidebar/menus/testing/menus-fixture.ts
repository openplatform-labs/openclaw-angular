import { NgComponentOutlet } from "@angular/common";
import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  inject,
  InjectionToken,
  type Signal,
  type Type,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { SIDEBAR_HOST, type SidebarHost } from "../../frame/sidebar-context";
import { createSidebarNavigation } from "../../frame/sidebar-navigation";
import { startSidebar } from "../../session-data/testing/sidebar-fixture";
import { SidebarMenuPanels } from "../sidebar-menu-panels";
import { createSidebarMenus, type SidebarMenusController } from "../sidebar-menus";

/** Test support only. The menus over the real state of the sidebar and a scripted gateway. */

prepareJsdomForPopovers();
prepareJsdomForCarbon();

const VIEW = new InjectionToken<{ view: Type<unknown>; inputs: Signal<Record<string, unknown>> }>(
  "The tested view",
);

@Component({
  selector: "test-menus",
  imports: [NgComponentOutlet],
  template: `<ng-container
    [ngComponentOutlet]="tested.view"
    [ngComponentOutletInputs]="tested.inputs()"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MenusHost {
  protected readonly tested = inject(VIEW);
}

export const TWO_AGENTS = {
  "agents.list": () => ({
    defaultId: "main",
    mainKey: "main",
    scope: "per-sender",
    agents: [{ id: "main", name: "Molty" }, { id: "research" }],
  }),
};

type Options = Omit<Parameters<typeof startSidebar>[0], "owner"> & {
  view?: Type<unknown>;
  /** Beside `host`. */
  viewInputs?: () => Record<string, unknown>;
};

export async function startMenus({
  view = SidebarMenuPanels,
  viewInputs = () => ({}),
  ...options
}: Options = {}) {
  let created: SidebarMenusController | undefined;
  const menus = () => (created ??= TestBed.runInInjectionContext(createSidebarMenus));
  const harness = await startSidebar({
    ...options,
    owner: {
      get menus() {
        return menus();
      },
    },
  });
  const { sidebar } = harness;
  menus().bind(sidebar.owner);
  const host: SidebarHost = {
    ...sidebar,
    menus: menus(),
    groupMenu: menus(),
    navigation: TestBed.runInInjectionContext(() => createSidebarNavigation(sidebar)),
  };
  const environmentInjector = createEnvironmentInjector(
    [
      { provide: SIDEBAR_HOST, useValue: host },
      {
        provide: VIEW,
        useValue: { view, inputs: computed(() => ({ host, ...viewInputs() })) },
      },
    ],
    TestBed.inject(EnvironmentInjector),
  );
  const shown = createComponent(MenusHost, { environmentInjector });
  TestBed.inject(ApplicationRef).attachView(shown.hostView);
  document.body.append(shown.location.nativeElement);
  onTestFinished(() => shown.destroy());

  const trigger = document.createElement("button");
  document.body.append(trigger);
  const find = (selector: string) => document.querySelector<HTMLElement>(selector);
  const get = (selector: string) => {
    const element = find(selector);
    if (!element) {
      throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
  };
  const { settle } = harness;
  await settle();
  return {
    ...harness,
    host,
    menus: menus(),
    shown,
    trigger,
    find,
    get,
    all: (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)],
    async click(target: string | HTMLElement) {
      (typeof target === "string" ? get(target) : target).click();
      await settle();
    },
    /** The rows of the open menu of a class, by id. */
    values: (menu: string) =>
      [...get(menu).querySelectorAll<HTMLElement>("[data-value]")].map((row) =>
        row.getAttribute("data-value"),
      ),
  };
}

export type MenusHarness = Awaited<ReturnType<typeof startMenus>>;
