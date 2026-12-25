import { signal, untracked } from "@angular/core";
import type {
  SidebarRecentSession,
  SidebarSessionGroupMenuState,
  SidebarSessionMenuState,
} from "@ui/components/app-sidebar-session-types.ts";
import { SESSION_MENU_OPEN_EVENT } from "@ui/components/session-progress-hovercard-target.ts";
import { CatalogMenuState } from "../../../shell/sidebar/catalogs/catalog-menu-state";
import type { SidebarMenusPort } from "../../../shell/sidebar/session-data/sidebar-menus-port";
import type { SidebarOwner } from "../../../shell/sidebar/session-data/sidebar-owner";
import { SessionWork } from "./session-work";

const GROUP_MENU_SIZE = { width: 224, height: 160 };
const EDGE = 8;

export type OpenSidebarSessionMenu = SidebarSessionMenuState & { trigger: HTMLElement | null };
export type OpenSidebarGroupMenu = SidebarSessionGroupMenuState & { trigger: HTMLElement | null };

/**
 * Which session or group of the sidebar has its menu open. This is the part of `SidebarMenusPort`
 * that belongs to sessions; `createSessionMenuProps` and `createGroupMenu` say what the menus show.
 */
export class SidebarSessionMenus {
  readonly #session = signal<OpenSidebarSessionMenu | null>(null);
  readonly #group = signal<OpenSidebarGroupMenu | null>(null);
  readonly #work = new SessionWork();
  #lifetime = new AbortController();
  #owner: SidebarOwner | undefined;

  /** A new object each time a menu opens. */
  readonly session = this.#session.asReadonly();
  readonly group = this.#group.asReadonly();
  /** The folder of the open session on this computer. */
  readonly work = this.#work.value;

  /** `dismissMenus` closes every menu of the sidebar, also these. */
  constructor(private readonly dismissMenus: () => void = () => this.close()) {}

  /** Call once the sidebar exists, which needs its menus first. No menu can open before. */
  bind(owner: SidebarOwner): void {
    this.#owner = owner;
  }

  /** Aborted while the sidebar is not shown, which retires what its menus have started. */
  get signal(): AbortSignal {
    return this.#lifetime.signal;
  }

  openSessionMenu(
    session: SidebarRecentSession,
    x: number,
    y: number,
    trigger: HTMLElement | null = null,
  ): void {
    const owner = this.#owner;
    if (!owner) {
      throw new Error("The session menus have no sidebar. Call bind() with its owner.");
    }
    // The hover card of the row closes on this event.
    trigger?.dispatchEvent(
      new CustomEvent(SESSION_MENU_OPEN_EVENT, { bubbles: true, composed: true }),
    );
    if (!owner.selectedSessionKeys.has(session.key)) {
      owner.clearSessionSelection();
    }
    this.dismissMenus();
    this.#session.set({ session, x, y, trigger });
    this.#work.load(() => owner.sessionDataContext, session);
  }

  closeSessionMenu(): void {
    this.#session.set(null);
    this.#work.clear();
  }

  openSessionGroupMenu(group: string, x: number, y: number, trigger: HTMLElement | null): void {
    this.dismissMenus();
    this.#group.set({
      group,
      x: Math.max(EDGE, Math.min(x, window.innerWidth - GROUP_MENU_SIZE.width - EDGE)),
      y: Math.max(EDGE, Math.min(y, window.innerHeight - GROUP_MENU_SIZE.height - EDGE)),
      trigger,
    });
  }

  closeSessionGroupMenu(options: { restoreFocus?: boolean } = {}): void {
    const trigger = untracked(this.#group)?.trigger;
    this.#group.set(null);
    if (options.restoreFocus) {
      trigger?.focus();
    }
  }

  /** Closes both menus. Returns whether one was open. */
  close(): boolean {
    const open = untracked(() => this.#session() !== null || this.#group() !== null);
    this.closeSessionMenu();
    this.closeSessionGroupMenu();
    return open;
  }

  connect(): void {
    if (!this.#lifetime.signal.aborted) {
      return;
    }
    this.#lifetime = new AbortController();
    const open = untracked(this.#session);
    const owner = this.#owner;
    if (open && owner) {
      this.#work.load(() => owner.sessionDataContext, open.session);
    }
  }

  disconnect(): void {
    this.#lifetime.abort();
    this.#work.release();
  }
}

/**
 * The menus of a sidebar that has only those of sessions, groups and catalogs:
 *
 *     const { menus, port } = createSidebarMenus();
 *     const sidebar = createSidebarSessions({ host, inputs, menus: port });
 *     menus.bind(sidebar.owner);
 *
 * The unit with the other menus makes its own port and uses SidebarSessionMenus in it.
 */
export function createSidebarMenus(): { menus: SidebarSessionMenus; port: SidebarMenusPort } {
  const dismiss = () => {
    const catalogOpen = untracked(() => catalogMenu.isOpen());
    catalogMenu.close();
    return menus.close() || catalogOpen;
  };
  const menus: SidebarSessionMenus = new SidebarSessionMenus(dismiss);
  const catalogMenu: CatalogMenuState = new CatalogMenuState(() => menus.close());
  const port: SidebarMenusPort = {
    agentMenuPosition: null,
    sessionSortMenuPosition: null,
    get sessionMenu() {
      return menus.session();
    },
    catalogMenu,
    openSessionMenu: (session, x, y, trigger) => menus.openSessionMenu(session, x, y, trigger),
    closeSessionMenu: () => menus.closeSessionMenu(),
    closeAgentMenu() {},
    closePositionedMenu() {},
    dismissTransientMenus: dismiss,
    connect: () => menus.connect(),
    disconnect: () => {
      catalogMenu.close();
      menus.disconnect();
    },
  };
  return { menus, port };
}
