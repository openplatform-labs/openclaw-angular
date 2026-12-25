import { DestroyRef, inject, signal } from "@angular/core";
import type { RouteId } from "@ui/app-route-paths.ts";
import type { ApplicationNavigationOptions } from "@ui/app/context-types.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";

/** Signal version of ui/src/lib/section-navigation.ts with the same exports. */
export type ListingSection = "automations" | "portals";
export type SectionLocation = { route: RouteId; options: ApplicationNavigationOptions };

type OpenedEntry = {
  scope: ReturnType<typeof gatewayPresentationScope>;
  location: SectionLocation;
};
type ItemsSource = () => boolean | undefined;

const opened = signal<ReadonlyMap<ListingSection, OpenedEntry>>(new Map());
const itemSources = signal<ReadonlyMap<ListingSection, ItemsSource>>(new Map());

/** The entry last opened in a section on this gateway. */
export function sectionLocation(
  gateway: ApplicationGateway,
  section: ListingSection,
): SectionLocation | null {
  const entry = opened().get(section);
  return entry?.scope === gatewayPresentationScope(gateway) ? entry.location : null;
}

export function rememberSectionLocation(
  gateway: ApplicationGateway,
  section: ListingSection,
  location: SectionLocation | null,
): void {
  if (!location) {
    forgetSectionLocation(section);
    return;
  }
  const scope = gatewayPresentationScope(gateway);
  opened.update((entries) => {
    const current = entries.get(section);
    if (
      current?.scope === scope &&
      current.location.route === location.route &&
      current.location.options.search === location.options.search &&
      current.location.options.pathname === location.options.pathname
    ) {
      return entries;
    }
    return new Map(entries).set(section, { scope, location });
  });
}

export function forgetSectionLocation(section: ListingSection): void {
  opened.update((entries) => without(entries, section));
}

/** Reports whether the section's list has items, until the calling context is destroyed. */
export function createSectionItemsSource(section: ListingSection, read: ItemsSource): void {
  inject(DestroyRef).onDestroy(() =>
    itemSources.update((sources) =>
      sources.get(section) === read ? without(sources, section) : sources,
    ),
  );
  itemSources.update((sources) => new Map(sources).set(section, read));
}

export function sectionListsItems(section: ListingSection): boolean {
  return itemSources().get(section)?.() !== false;
}

function without<V>(
  entries: ReadonlyMap<ListingSection, V>,
  section: ListingSection,
): ReadonlyMap<ListingSection, V> {
  if (!entries.has(section)) {
    return entries;
  }
  const next = new Map(entries);
  next.delete(section);
  return next;
}
