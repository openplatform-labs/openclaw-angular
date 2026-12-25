import { afterRenderEffect, computed, effect, untracked } from "@angular/core";
import type { CatalogGroupsHost } from "./catalog-groups-host";
import type { CatalogRowView, CatalogView } from "./catalog-view-model";

const ROW = "[data-catalog-session-key]";
const LINK = ".sidebar-recent-session__link";
const MENU_BUTTON = "[data-catalog-session-menu]";
const CONTROLS = [
  LINK,
  "[data-child-session-toggle]",
  "[data-sidebar-session-pin]",
  "[data-sidebar-session-archive]",
  "[data-sidebar-session-menu]",
  MENU_BUTTON,
] as const;

type FocusedControl = { identityKey: string; selector: string };

/**
 * A row becomes another element when a session of OpenClaw starts or stops continuing it, and a
 * new order moves it. The focus stays on the same control of the same session through both, and an
 * open menu keeps a trigger or closes. Replaces createCatalogSessionRowRef of
 * ui/src/components/app-sidebar-session-catalog-row.ts. Call it in the component of the catalog.
 */
export function keepCatalogRowFocus(options: {
  element: HTMLElement;
  host: () => CatalogGroupsHost;
  catalog: () => CatalogView;
}): void {
  const { element, host, catalog } = options;
  const { ownerDocument: document } = element;
  const rows = computed(() => shownRows(catalog()));
  let focused: FocusedControl | undefined;
  let continued: readonly CatalogRowView[] = [];

  const findRow = (identityKey: string) =>
    [...element.querySelectorAll<HTMLElement>(ROW)].find(
      (row) => row.dataset["catalogSessionKey"] === identityKey,
    );

  // Runs before the rows render, while the focused element is still there.
  effect(() => {
    rows();
    focused = untracked(() => focusedControl(element));
  });
  afterRenderEffect(() => {
    const shown = rows();
    untracked(() => {
      const released = releaseSessionMenu(host(), continued, shown);
      const claimed = followCatalogMenu(host(), shown, findRow);
      continued = shown.filter((row) => row.session);
      const owner = released ?? claimed;
      const target = focused ?? (owner && { identityKey: owner.identityKey, selector: LINK });
      focused = undefined;
      if (!target) {
        return;
      }
      // A menu that closes returns the focus first.
      queueMicrotask(() => {
        const row = findRow(target.identityKey);
        if (row && document.activeElement === document.body) {
          const control = row.querySelector<HTMLElement>(target.selector);
          (control ?? row.querySelector<HTMLElement>(LINK))?.focus({ preventScroll: true });
        }
      });
    });
  });
}

function shownRows(catalog: CatalogView): CatalogRowView[] {
  return catalog.hosts.flatMap(({ groups, ungrouped }) =>
    [...groups.map(({ page }) => page), ungrouped].flatMap((page) => page?.rows ?? []),
  );
}

function focusedControl(element: HTMLElement): FocusedControl | undefined {
  const { activeElement } = element.ownerDocument;
  if (!activeElement || !element.contains(activeElement)) {
    return undefined;
  }
  const identityKey = activeElement.closest<HTMLElement>(ROW)?.dataset["catalogSessionKey"];
  const selector = CONTROLS.find((control) => activeElement.matches(control));
  return identityKey && selector ? { identityKey, selector } : undefined;
}

/** The menu of a session belongs to its row and goes with it. */
function releaseSessionMenu(
  host: CatalogGroupsHost,
  previous: readonly CatalogRowView[],
  shown: readonly CatalogRowView[],
): CatalogRowView | undefined {
  const { sidebarMenus } = host.owner;
  const open = sidebarMenus.sessionMenu?.session.key;
  const released = previous.find(({ session }) => session !== undefined && session.key === open);
  if (!released || shown.some(({ session }) => session?.key === open)) {
    return undefined;
  }
  sidebarMenus.closeSessionMenu();
  return released;
}

/** A session row has another menu, so the open one closes. A new catalog row takes it over. */
function followCatalogMenu(
  { catalogMenu }: CatalogGroupsHost,
  shown: readonly CatalogRowView[],
  findRow: (identityKey: string) => HTMLElement | undefined,
): CatalogRowView | undefined {
  const row = shown.find(({ catalogKey }) => catalogMenu.isOpenFor(catalogKey));
  if (row?.session) {
    catalogMenu.close();
    return row;
  }
  if (row) {
    catalogMenu.retargetTrigger(
      row.catalogKey,
      findRow(row.identityKey)?.querySelector(MENU_BUTTON) ?? undefined,
    );
  }
  return undefined;
}
