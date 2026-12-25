import { computed, signal, untracked } from "@angular/core";
import type { CatalogSessionMenuRequest } from "@ui/components/app-sidebar-session-catalogs.ts";
import { SESSION_MENU_OPEN_EVENT } from "@ui/components/session-progress-hovercard-target.ts";
import type { CatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";

/** The menu of one catalog session, opened at a point of the viewport. */
export type OpenCatalogSessionMenu = CatalogSessionMenuRequest & { x: number; y: number };

/**
 * Which catalog session has its menu open. Replaces createSidebarCatalogMenu of
 * ui/src/components/app-sidebar-catalog-menu.tsx. Its reads track signals.
 */
export class CatalogMenuState {
  readonly #beforeOpen: () => void;
  readonly #state = signal<{ menu: OpenCatalogSessionMenu; trigger: HTMLElement | null } | null>(
    null,
  );

  readonly menu = computed(() => this.#state()?.menu ?? null);
  /** Where focus returns when the menu closes. */
  readonly trigger = computed(() => this.#state()?.trigger ?? null);

  /** `beforeOpen` closes the other menus of the sidebar. */
  constructor(beforeOpen: () => void = () => {}) {
    this.#beforeOpen = beforeOpen;
  }

  isOpen(): boolean {
    return this.#state() !== null;
  }

  isOpenFor(key: CatalogSessionKey): boolean {
    const open = this.menu()?.key;
    return open !== undefined && sameCatalogSession(open, key);
  }

  open(
    request: CatalogSessionMenuRequest,
    x: number,
    y: number,
    trigger: HTMLElement | null = null,
  ): void {
    // The hover card of the row closes on this event.
    trigger?.dispatchEvent(
      new CustomEvent(SESSION_MENU_OPEN_EVENT, { bubbles: true, composed: true }),
    );
    this.#beforeOpen();
    this.#state.set({ menu: { ...request, x, y }, trigger });
  }

  close(): void {
    this.#state.set(null);
  }

  /** A live update can replace the row whose menu is open. Focus then returns to the new one. */
  retargetTrigger(key: CatalogSessionKey, element: Element | undefined): void {
    if (!(element instanceof HTMLElement) || !untracked(() => this.isOpenFor(key))) {
      return;
    }
    queueMicrotask(() => {
      this.#state.update((state) =>
        state &&
        sameCatalogSession(state.menu.key, key) &&
        element.isConnected &&
        !state.trigger?.isConnected
          ? { ...state, trigger: element }
          : state,
      );
    });
  }
}

export function sameCatalogSession(left: CatalogSessionKey, right: CatalogSessionKey): boolean {
  return (
    left.catalogId === right.catalogId &&
    left.hostId === right.hostId &&
    left.threadId === right.threadId &&
    left.sourceHomeId === right.sourceHomeId
  );
}
