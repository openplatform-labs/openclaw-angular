import { computed, inject, InjectionToken, signal, type Signal } from "@angular/core";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";

/** Replaces ui/src/components/sidebar-rename-order.ts. */
export type SidebarRenameScope = {
  readonly editing: Signal<boolean>;
  /** Call while a title is edited. The returned function ends it. */
  hold(): () => void;
};

/** Provided by each section, so that its rows keep their places while a title in it is edited. */
export const SIDEBAR_RENAME_SCOPE = new InjectionToken<SidebarRenameScope>("SidebarRenameScope");

export function createSidebarRenameScope(): SidebarRenameScope {
  const editors = signal(0);
  return {
    editing: computed(() => editors() > 0),
    hold() {
      editors.update((count) => count + 1);
      return () => editors.update((count) => count - 1);
    },
  };
}

export function orderWhileRenaming(
  current: readonly SidebarRecentSession[],
  previous: readonly SidebarRecentSession[] | undefined,
  editing: (() => boolean) | undefined,
): readonly SidebarRecentSession[] {
  if (current.length < 2 || !previous?.length || !editing?.()) {
    return current;
  }
  const remaining = new Map(current.map((row) => [row.key, row]));
  const held: SidebarRecentSession[] = [];
  for (const row of previous) {
    const next = remaining.get(row.key);
    if (next) {
      held.push(next);
      remaining.delete(row.key);
    }
  }
  return [...held, ...remaining.values()];
}

/** The rows in the order they had when the edit began. New rows go to the end. */
export function heldRowOrder(
  rows: () => readonly SidebarRecentSession[],
): Signal<readonly SidebarRecentSession[]> {
  const scope = inject(SIDEBAR_RENAME_SCOPE, { optional: true });
  let previous: readonly SidebarRecentSession[] | undefined;
  return computed(() => (previous = orderWhileRenaming(rows(), previous, scope?.editing)));
}
