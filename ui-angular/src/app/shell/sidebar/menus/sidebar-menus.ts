import {
  afterNextRender,
  DestroyRef,
  inject,
  Injector,
  signal,
  untracked,
  type WritableSignal,
} from "@angular/core";
import type { NavigationRouteId } from "@ui/app-navigation.ts";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { SidebarSessionMenus } from "../../../shared/session-actions/sidebar/sidebar-session-menus";
import { CatalogMenuState } from "../catalogs/catalog-menu-state";
import type {
  PluginNavigation,
  SidebarFilterMenu,
  SidebarMenuPosition,
  SidebarMenus,
  SidebarPositionedMenu,
} from "../frame/sidebar-menus";
import type { SidebarOwner } from "../session-data/sidebar-owner";

const AGENT_MENU_HOVER_OPEN_DELAY_MS = 300;
const AGENT_MENU_HOVER_CLOSE_DELAY_MS = 200;
const AGENT_MENU_WIDTH_PX = 300;
const IDENTITY_MENU_WIDTH_PX = 240;
const EDGE_PX = 8;

export type RailPinMenuPosition = SidebarMenuPosition & {
  readonly entry: string;
  readonly label: string;
};
export type PluginNavigationMenuPosition = SidebarMenuPosition & {
  readonly entry: PluginNavigation;
};
export type CatalogViewMenuPosition = SidebarMenuPosition & { readonly catalogId: string };
export type AgentMenuPosition = {
  readonly x: number;
  readonly top: number;
  /** Beside the rail. */
  readonly placement?: "right-start";
};
export type IdentityMenuPosition = {
  readonly x: number;
  /** From the bottom edge of the window: the menu grows upwards. */
  readonly bottom: number;
  /** Of the button that opened it. */
  readonly width: number;
  readonly placement?: "right-end";
};
/** On a small screen the owners take the place of the other rows of the catalog view menu. */
export type SidebarFilterMenuView = "root" | "specific-owner";

type Positions = {
  railPin: RailPinMenuPosition;
  pluginNavigation: PluginNavigationMenuPosition;
  sessionSort: SidebarMenuPosition;
  peopleFilter: SidebarMenuPosition;
  automationsFilter: SidebarMenuPosition;
  catalogView: CatalogViewMenuPosition;
  identity: IdentityMenuPosition;
};
type OpenMenus = {
  readonly [Menu in SidebarPositionedMenu]: WritableSignal<Positions[Menu] | null>;
};
/** What a menu that is on screen offers to the state. */
type MenuHandle = { focusFirst(): void };

const POSITIONED_MENUS = [
  "railPin",
  "pluginNavigation",
  "sessionSort",
  "peopleFilter",
  "automationsFilter",
  "catalogView",
  "identity",
] as const satisfies readonly SidebarPositionedMenu[];

/** Keeps a menu of this size inside the window. */
function menuPosition(x: number, y: number, width: number, height: number): SidebarMenuPosition {
  return {
    x: Math.max(EDGE_PX, Math.min(x, window.innerWidth - width - EDGE_PX)),
    y: Math.max(EDGE_PX, Math.min(y, window.innerHeight - height - EDGE_PX)),
  };
}

/** The rail that holds a button. In the drawer of a small screen menus open below the button. */
function railAround(trigger: HTMLElement): Element | null {
  return trigger.closest(".shell--mobile-nav") ? null : trigger.closest(".sidebar-rail");
}

/**
 * Which menu of the sidebar is open and where. Replaces the state of
 * ui/src/components/sidebar-menus.tsx; SidebarMenusView draws what it says. A position is a new
 * object each time a menu opens. The getters track signals.
 */
export class SidebarMenusController implements SidebarMenus {
  readonly railPins = new Map<string, HTMLElement>();
  focusAgentRoster: (() => void) | undefined;

  /** The menus of sessions and groups, with the work folder of the open session. */
  readonly sessions = new SidebarSessionMenus(() => this.dismissTransientMenus());
  readonly catalogMenu = new CatalogMenuState(() => this.dismissTransientMenus());
  readonly group = this.sessions.group;

  readonly #open: OpenMenus = {
    railPin: signal<RailPinMenuPosition | null>(null),
    pluginNavigation: signal<PluginNavigationMenuPosition | null>(null),
    sessionSort: signal<SidebarMenuPosition | null>(null),
    peopleFilter: signal<SidebarMenuPosition | null>(null),
    automationsFilter: signal<SidebarMenuPosition | null>(null),
    catalogView: signal<CatalogViewMenuPosition | null>(null),
    identity: signal<IdentityMenuPosition | null>(null),
  };
  readonly #agent = signal<AgentMenuPosition | null>(null);
  readonly #agentMode = signal<"hover" | "click">("click");
  readonly #agentDialog = signal(false);
  readonly #filterView = signal<SidebarFilterMenuView>("root");
  readonly #loadWanted = signal(false);

  readonly #triggers = new Map<SidebarPositionedMenu | "agent", HTMLElement>();
  readonly #handles = new Map<"catalogView" | "agent", MenuHandle>();
  #hoverOpen: ReturnType<typeof setTimeout> | undefined;
  #hoverClose: ReturnType<typeof setTimeout> | undefined;
  #focusBeforeHover: HTMLElement | null = null;
  #owner: SidebarOwner | undefined;

  constructor(private readonly injector: Injector) {
    injector.get(DestroyRef).onDestroy(() => this.disconnect());
  }

  bind(owner: SidebarOwner): void {
    this.#owner = owner;
    this.sessions.bind(owner);
  }

  connect(): void {
    this.sessions.connect();
  }

  disconnect(): void {
    this.sessions.disconnect();
    this.#clearHoverTimers();
  }

  // What is open

  get sessionMenu() {
    return this.sessions.session();
  }
  get sessionSortMenuPosition() {
    return this.#open.sessionSort();
  }
  get peopleFilterMenuPosition() {
    return this.#open.peopleFilter();
  }
  get automationsFilterMenuPosition() {
    return this.#open.automationsFilter();
  }
  get catalogViewMenuPosition() {
    return this.#open.catalogView();
  }
  get railPinMenuPosition() {
    return this.#open.railPin();
  }
  get pluginNavigationMenuPosition() {
    return this.#open.pluginNavigation();
  }
  get identityMenuPosition() {
    return this.#open.identity();
  }
  get agentMenuPosition() {
    return this.#agent();
  }
  /** How the agent menu was opened. Opened by a resting mouse it leaves the focus alone. */
  get agentMenuMode() {
    return this.#agentMode();
  }
  get agentCreateDialogOpen() {
    return this.#agentDialog();
  }
  get filterMenuView() {
    return this.#filterView();
  }
  /** Something is on screen, or will be in a moment, that needs the code of the menus. */
  get needsView(): boolean {
    return (
      this.#loadWanted() ||
      this.#agentDialog() ||
      this.#agent() !== null ||
      this.sessions.session() !== null ||
      this.sessions.group() !== null ||
      this.catalogMenu.isOpen() ||
      POSITIONED_MENUS.some((menu) => this.#open[menu]() !== null)
    );
  }

  /** The button that a menu belongs to. */
  trigger(menu: SidebarPositionedMenu | "agent"): HTMLElement | null {
    return this.#triggers.get(menu) ?? null;
  }

  isRouteEnabled(route: NavigationRouteId): boolean {
    return this.#owner?.enabledRouteIds?.includes(route) ?? true;
  }

  dismissTransientMenus(): boolean {
    return untracked(() => {
      const open =
        this.#agent() !== null ||
        this.sessions.session() !== null ||
        this.sessions.group() !== null ||
        this.catalogMenu.isOpen() ||
        POSITIONED_MENUS.some((menu) => this.#open[menu]() !== null);
      POSITIONED_MENUS.forEach((menu) => this.closePositionedMenu(menu));
      this.sessions.close();
      this.catalogMenu.close();
      this.closeAgentMenu();
      return open;
    });
  }

  // Sessions and groups

  openSessionMenu(
    session: SidebarRecentSession,
    x: number,
    y: number,
    trigger: HTMLElement | null = null,
  ): void {
    this.sessions.openSessionMenu(session, x, y, trigger);
  }

  closeSessionMenu(): void {
    this.sessions.closeSessionMenu();
  }

  openSessionGroupMenu(group: string, x: number, y: number, trigger: HTMLElement | null): void {
    this.sessions.openSessionGroupMenu(group, x, y, trigger);
  }

  closeSessionGroupMenu(options?: { restoreFocus?: boolean }): void {
    this.sessions.closeSessionGroupMenu(options);
  }

  // Menus at a point

  closePositionedMenu(
    menu: SidebarPositionedMenu,
    { restoreFocus = false }: { restoreFocus?: boolean } = {},
  ): void {
    this.#open[menu].set(null);
    this.#releaseTrigger(menu, restoreFocus);
  }

  openRailPinMenu(
    entry: string,
    label: string,
    x: number,
    y: number,
    trigger: HTMLElement | null,
  ): void {
    this.#openAt("railPin", { ...menuPosition(x, y, 200, 140), entry, label }, trigger);
  }

  togglePositionedMenu(menu: SidebarFilterMenu, trigger: HTMLElement): void {
    if (untracked(this.#open[menu])) {
      this.closePositionedMenu(menu);
      return;
    }
    const { right, bottom } = trigger.getBoundingClientRect();
    // Also closes the card of a person, which only the owner knows.
    this.#owner?.dismissTransientMenus();
    const [width, height] = menu === "sessionSort" ? [200, 280] : [320, 160];
    this.#openAt(menu, menuPosition(right, bottom + 4, width, height), trigger);
  }

  openPluginNavigationMenu(
    entry: PluginNavigation,
    x: number,
    y: number,
    trigger: HTMLElement,
  ): void {
    const count = entry.value.actions?.length ?? 0;
    if (entry.signal.aborted || count === 0) {
      return;
    }
    const position = { ...menuPosition(x, y, 240, count * 40 + 16), entry };
    this.#openAt("pluginNavigation", position, trigger);
  }

  toggleCatalogViewMenu(catalogId: string, trigger: HTMLElement): void {
    if (untracked(this.#open.catalogView)?.catalogId === catalogId) {
      this.closePositionedMenu("catalogView");
      return;
    }
    const { right, bottom } = trigger.getBoundingClientRect();
    this.openCatalogViewMenu(catalogId, right, bottom + 4, trigger);
  }

  openCatalogViewMenu(
    catalogId: string,
    x: number,
    y: number,
    trigger: HTMLElement | null = null,
  ): void {
    this.#filterView.set("root");
    this.#openAt("catalogView", { ...menuPosition(x, y, 200, 360), catalogId }, trigger);
  }

  setFilterMenuView(view: SidebarFilterMenuView): void {
    if (!untracked(this.#open.catalogView)) {
      return;
    }
    this.#filterView.set(view);
    this.afterRender(() => this.#handles.get("catalogView")?.focusFirst());
  }

  toggleIdentityMenu(trigger: HTMLElement): void {
    if (untracked(this.#open.identity)) {
      this.closePositionedMenu("identity");
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const width = Math.max(IDENTITY_MENU_WIDTH_PX, rect.width);
    const rail = railAround(trigger);
    const position: IdentityMenuPosition = {
      x: rail
        ? rail.getBoundingClientRect().right
        : Math.max(EDGE_PX, Math.min(rect.right - width, window.innerWidth - width - EDGE_PX)),
      bottom: Math.max(EDGE_PX, window.innerHeight - (rail ? rect.bottom : rect.top) + 4),
      width: rect.width,
      ...(rail ? { placement: "right-end" as const } : {}),
    };
    this.#openAt("identity", position, trigger);
  }

  // The agent menu, which also opens under a resting mouse

  toggleAgentMenu(trigger: HTMLElement): void {
    this.#clearHoverTimers();
    if (!untracked(this.#agent)) {
      this.#openAgentMenu(trigger, "click");
      return;
    }
    if (untracked(this.#agentMode) === "click") {
      this.closeAgentMenu();
      return;
    }
    this.#focusBeforeHover = null;
    this.#agentMode.set("click");
    this.afterRender(() => {
      if (this.#agent() && this.#agentMode() === "click" && this.trigger("agent") === trigger) {
        this.#handles.get("agent")?.focusFirst();
      }
    });
  }

  scheduleAgentMenuHoverOpen(trigger: HTMLElement, event: PointerEvent): void {
    this.handleAgentMenuPointerEnter();
    if (
      untracked(this.#agent) ||
      this.#hoverOpen !== undefined ||
      event.pointerType === "touch" ||
      !window.matchMedia("(hover: hover) and (pointer: fine)").matches
    ) {
      return;
    }
    this.#loadWanted.set(true);
    this.#hoverOpen = setTimeout(() => {
      this.#hoverOpen = undefined;
      this.#openAgentMenu(trigger, "hover");
    }, AGENT_MENU_HOVER_OPEN_DELAY_MS);
  }

  handleAgentMenuTriggerPointerLeave(): void {
    clearTimeout(this.#hoverOpen);
    this.#hoverOpen = undefined;
    this.handleAgentMenuPointerLeave();
  }

  handleAgentMenuPointerEnter(): void {
    clearTimeout(this.#hoverClose);
    this.#hoverClose = undefined;
  }

  handleAgentMenuPointerLeave(): void {
    const openByHover = () => untracked(() => this.#agent() && this.#agentMode() === "hover");
    if (!openByHover()) {
      return;
    }
    clearTimeout(this.#hoverClose);
    this.#hoverClose = setTimeout(() => {
      this.#hoverClose = undefined;
      if (openByHover() && !document.activeElement?.closest(".sidebar-agent-menu")) {
        this.closeAgentMenu();
      }
    }, AGENT_MENU_HOVER_CLOSE_DELAY_MS);
  }

  /** The focus goes back to where it was before a resting mouse opened the menu. */
  restoreFocusAfterAgentMenuHoverOpen(): void {
    if (!untracked(this.#agent) || untracked(this.#agentMode) !== "hover") {
      return;
    }
    const previous = this.#focusBeforeHover;
    this.#focusBeforeHover = null;
    const active = document.activeElement;
    if (previous && previous !== document.body && previous.isConnected) {
      previous.focus({ preventScroll: true });
    } else if (active instanceof HTMLElement && active.closest(".sidebar-agent-menu")) {
      active.blur();
    }
  }

  closeAgentMenu({ restoreFocus = false }: { restoreFocus?: boolean } = {}): void {
    this.#clearHoverTimers();
    this.#focusBeforeHover = null;
    this.#agent.set(null);
    this.#releaseTrigger("agent", restoreFocus);
  }

  openAgentCreateDialog(): void {
    this.closeAgentMenu();
    this.#agentDialog.set(true);
  }

  closeAgentCreateDialog(): void {
    this.#agentDialog.set(false);
  }

  /** The code of the menus could not load. The next opening asks for it again. */
  viewFailed(): void {
    this.dismissTransientMenus();
    this.closeAgentCreateDialog();
    this.#loadWanted.set(false);
  }

  /** A menu tells that it is on screen. Returns its release. */
  mount(menu: "catalogView" | "agent", handle: MenuHandle): () => void {
    this.#handles.set(menu, handle);
    return () => {
      if (this.#handles.get(menu) === handle) {
        this.#handles.delete(menu);
      }
    };
  }

  #openAgentMenu(trigger: HTMLElement, mode: "hover" | "click"): void {
    const rect = trigger.getBoundingClientRect();
    const rail = railAround(trigger);
    this.dismissTransientMenus();
    this.#triggers.set("agent", trigger);
    this.#focusBeforeHover =
      mode === "hover" && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    this.#owner?.ensureAgentMenuIdentities();
    this.#agentMode.set(mode);
    this.#agent.set(
      rail
        ? { x: rail.getBoundingClientRect().right, top: rect.top, placement: "right-start" }
        : {
            x: Math.max(
              EDGE_PX,
              Math.min(rect.left, window.innerWidth - AGENT_MENU_WIDTH_PX - EDGE_PX),
            ),
            top: Math.min(rect.bottom + 4, window.innerHeight - EDGE_PX),
          },
    );
  }

  #openAt<Menu extends SidebarPositionedMenu>(
    menu: Menu,
    position: Positions[Menu],
    trigger: HTMLElement | null,
  ): void {
    this.dismissTransientMenus();
    if (trigger) {
      this.#triggers.set(menu, trigger);
    }
    this.#open[menu].set(position);
  }

  #releaseTrigger(menu: SidebarPositionedMenu | "agent", restoreFocus: boolean): void {
    const trigger = this.#triggers.get(menu);
    this.#triggers.delete(menu);
    if (restoreFocus) {
      trigger?.focus();
    }
  }

  #clearHoverTimers(): void {
    clearTimeout(this.#hoverOpen);
    this.#hoverOpen = undefined;
    this.handleAgentMenuPointerEnter();
  }

  /** For what needs the rows that a choice leads to. Also runs when the menu has gone. */
  afterRender(run: () => void): void {
    afterNextRender(() => untracked(run), { injector: this.injector });
  }
}

/**
 * The menus for `createSidebarSessions({ menus })`. Call it in the component of the sidebar, then
 * `bind(owner)`, and show them with SidebarMenusView.
 */
export function createSidebarMenus(): SidebarMenusController {
  return new SidebarMenusController(inject(Injector));
}

/** The state behind `host.menus`, for the views in this folder. */
export function menusController(host: { readonly menus: SidebarMenus }): SidebarMenusController {
  if (host.menus instanceof SidebarMenusController) {
    return host.menus;
  }
  throw new Error("The views of the sidebar menus need the menus of createSidebarMenus().");
}
