import type { ClosedPermanentPortal, PortalSummary } from "@openclaw/gateway-protocol";
import { listen } from "@ui/lib/reactive/listener.ts";
import { VisitMemory } from "../../../shared/history/visit-memory";

/*
 * Replaces ui/src/pages/portals/portals-inventory-scroll.ts, which looks an entry of the history up
 * by its object. The router puts another object in its place on each Back.
 */

type Inventory = {
  readonly portals: readonly PortalSummary[];
  readonly closedPermanent: readonly ClosedPermanentPortal[];
};
/** The position holds only for the same list in the same place. */
type Position = { readonly top: number; readonly list: string };

const positions = new VisitMemory<Position>();

function inventoryRows({ portals, closedPermanent }: Inventory): unknown[] {
  return [
    portals.map(({ id, title, port, description, permanent }) => [
      id,
      title,
      port,
      description,
      Boolean(permanent),
    ]),
    closedPermanent.map(({ name, title, port }) => [name, title, port]),
  ];
}

/** Restores the position of the list on Back and Forward. Returns the release function. */
export function trackInventoryScroll(
  rail: HTMLElement,
  readInventory: () => Inventory,
  readScope: () => number,
): (() => void) | undefined {
  const navigation = globalThis.navigation as Navigation | undefined;
  let entry = navigation?.currentEntry;
  if (!navigation || !entry) return undefined;
  const describe = (): string =>
    JSON.stringify([
      rail.clientWidth,
      rail.scrollHeight - rail.clientHeight,
      readScope(),
      inventoryRows(readInventory()),
    ]);
  const restore = (visit: NavigationHistoryEntry): void => {
    const saved = positions.get(visit);
    positions.delete(visit);
    rail.scrollTop = saved?.list === describe() ? saved.top : 0;
  };
  restore(entry);
  return listen(navigation, "currententrychange", () => {
    const next = navigation.currentEntry;
    const previous = entry;
    entry = next;
    if (!previous || !next || previous.key === next.key) return;
    if (rail.scrollTop > 0) positions.set(previous, { top: rail.scrollTop, list: describe() });
    restore(next);
  });
}
