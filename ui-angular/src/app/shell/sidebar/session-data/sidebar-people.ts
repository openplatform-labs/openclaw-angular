import { computed, DestroyRef, type Signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  sidebarPresenceActivityScope,
  sidebarPresenceActivityViewers,
} from "@ui/components/app-sidebar-presence.ts";
import type { AppSidebarSessionNavigationElement } from "@ui/components/app-sidebar-session-navigation.ts";
import { registerPersonActivityData } from "@ui/components/person-activity-data.ts";
import { createPresenceActivityLifecycle } from "@ui/lib/presence-activity-lifecycle.ts";
import { profileDirectory } from "@ui/lib/profile-directory.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { subscribableSignal } from "../../../core/adapters/owner-signal";

/** Replaces ui/src/components/sidebar-people.ts, without its hover card. */

export type SidebarPeopleStatusFilter = "all" | "running";
export type SidebarPeopleSortMode = "presence" | "running" | "open" | "name";
export type SidebarPeoplePresenceFilter = "online" | "all";

/** How the list of people is filtered and sorted. It is saved with the sidebar snapshot only. */
export class SidebarPeoplePreferences {
  presenceFilter: SidebarPeoplePresenceFilter = "online";
  statusFilter: SidebarPeopleStatusFilter = "all";
  sortMode: SidebarPeopleSortMode = "presence";

  constructor(private readonly notify: () => void) {}

  set<K extends "presenceFilter" | "statusFilter" | "sortMode">(key: K, value: this[K]): void {
    this[key] = value;
    this.notify();
  }

  resetView(): void {
    this.statusFilter = "all";
    this.sortMode = "presence";
    this.notify();
  }
}

type ProfileDirectoryState = ReturnType<typeof profileDirectory>;

export type SidebarPeople = {
  /** Everyone the Gateway knows, while the list shows people who are offline too. */
  readonly directory: Signal<ProfileDirectoryState | undefined>;
  connect(): () => void;
  /** Arms the timer that ends "active now" for the people on screen. */
  synchronizeActivity(): void;
  /** Call after a render: other people may be on screen. */
  synchronizeRendered(): void;
};

export type SidebarPeopleOptions = AdapterOptions & {
  context: ApplicationContext;
  owner: AppSidebarSessionNavigationElement;
  preferences: SidebarPeoplePreferences;
  /** Tracks the publications of `owner` and its navigation view. */
  track: () => void;
};

export function createSidebarPeople(options: SidebarPeopleOptions): SidebarPeople {
  const { context, owner, preferences, track } = options;
  const injector = adapterInjector(createSidebarPeople, options);
  let presentedScope = "";
  let disconnect: (() => void) | undefined;
  const activity = createPresenceActivityLifecycle(
    () => (owner.connected ? sidebarPresenceActivityViewers(owner) : []),
    () => owner.refreshPresencePresentation(),
  );
  const source = computed(() => {
    track();
    return owner.navigationView === "online" && preferences.presenceFilter === "all"
      ? profileDirectory(context.gateway)
      : null;
  });
  const directory = subscribableSignal(source, (state) => state, { injector });
  injector.get(DestroyRef).onDestroy(() => disconnect?.());

  return {
    directory,
    connect() {
      disconnect?.();
      const stops = [
        registerPersonActivityData(context, owner.sessionData),
        context.gateway.subscribeEvents(({ event }) => {
          if (event === "presence") {
            activity.sync();
          }
        }),
      ];
      activity.connect();
      const stop = () => {
        if (disconnect === stop) {
          disconnect = undefined;
          stops.forEach((release) => release());
          activity.disconnect();
        }
      };
      return (disconnect = stop);
    },
    synchronizeActivity: () => activity.sync(),
    synchronizeRendered() {
      const { online, activityProfileIds } = sidebarPresenceActivityScope(owner);
      const scope = JSON.stringify([online, ...[...activityProfileIds].toSorted()]);
      if (scope !== presentedScope) {
        presentedScope = scope;
        activity.sync();
      }
    },
  };
}
