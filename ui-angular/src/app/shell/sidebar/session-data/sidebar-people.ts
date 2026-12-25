import { computed, DestroyRef, type Injector, type Signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  sidebarPresenceActivityScope,
  sidebarPresenceActivityViewers,
} from "@ui/components/app-sidebar-presence.ts";
import type { AppSidebarSessionNavigationElement as SidebarElement } from "@ui/components/app-sidebar-session-navigation.ts";
import { registerPersonActivityData } from "@ui/components/person-activity-data.ts";
import type { SidebarPeopleRuntime } from "@ui/components/sidebar-people.runtime.ts";
import { createPresenceActivityLifecycle } from "@ui/lib/presence-activity-lifecycle.ts";
import { profileDirectory } from "@ui/lib/profile-directory.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { showToast } from "@ui/lib/toast.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { subscribableSignal } from "../../../core/adapters/owner-signal";

/** Replaces ui/src/components/sidebar-people.ts. */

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
  /** Call after a render: other people may be on screen, and an open card may be out of date. */
  synchronizeRendered(): void;
  /** Closes the card of a person. Returns whether one was open. */
  dismiss(): boolean;
};

export type SidebarPeopleOptions = AdapterOptions & {
  context: ApplicationContext;
  owner: SidebarElement;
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
  const card = createPersonCard(owner, injector);
  injector.get(DestroyRef).onDestroy(() => disconnect?.());

  return {
    directory,
    dismiss: card.dismiss,
    connect() {
      disconnect?.();
      const stops = [
        registerPersonActivityData(context, owner.sessionData),
        context.gateway.subscribeEvents(({ event }) => {
          if (event === "presence") {
            activity.sync();
          }
        }),
        card.connect(),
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
      card.synchronize();
    },
  };
}

/** What describes the sidebar when a card was asked for. The card is for that moment only. */
const cardScope = ({ activeRouteId, sessionKey, sessionDataContext }: SidebarElement) => {
  const gateway = sessionDataContext?.gateway;
  const snapshot = gateway?.snapshot;
  return [gateway, snapshot?.client, snapshot?.hello, activeRouteId, sessionKey];
};

/**
 * Opens the card of a person whose element has `data-person-card`, by pointer, focus or click. Its
 * code loads with the first of them.
 */
function createPersonCard(owner: SidebarElement, injector: Injector) {
  let runtime: SidebarPeopleRuntime | undefined;
  let loading: Promise<typeof import("@ui/components/sidebar-people.runtime.ts")> | undefined;
  let generation = 0;
  let pendingTarget: HTMLElement | undefined;
  let stopPending: (() => void)[] = [];

  const load = async () => {
    const [module, { providePersonActivityCards }] = await Promise.all([
      import("@ui/components/sidebar-people.runtime.ts"),
      import("./substitutes/person-activity-card"),
    ]);
    providePersonActivityCards(injector);
    return module;
  };
  const clearPending = () => {
    pendingTarget = undefined;
    stopPending.forEach((stop) => stop());
    stopPending = [];
  };
  const dismiss = () => {
    generation += 1;
    clearPending();
    return runtime?.dismiss() ?? false;
  };
  const cancelPending = (event: Event) => {
    if (
      event instanceof KeyboardEvent
        ? event.key === "Escape"
        : event.target instanceof Node && !pendingTarget?.contains(event.target)
    ) {
      dismiss();
    }
  };
  const handleEvent = (event: Event) => {
    if (!owner.isConnected || !(event.target instanceof Element)) {
      return;
    }
    if (event.type === "click" && event.target.closest("a[href]")) {
      return;
    }
    if (runtime) {
      runtime.handleEvent(event);
      return;
    }
    const target = event.target.closest<HTMLElement>("[data-person-card]");
    if (!target || !["pointerover", "focusin", "click"].includes(event.type)) {
      return;
    }
    const request = ++generation;
    clearPending();
    pendingTarget = target;
    stopPending = [
      listen(document, "pointerdown", cancelPending, true),
      listen(document, "keydown", cancelPending, true),
    ];
    const scope = cardScope(owner);
    const startedAt = performance.now();
    loading ??= load();
    loading.then(
      (module) => {
        if (request !== generation) {
          return;
        }
        clearPending();
        const now = cardScope(owner);
        if (
          owner.isConnected &&
          target.isConnected &&
          scope.every((value, index) => value === now[index])
        ) {
          runtime ??= new module.SidebarPeopleRuntime(owner);
          runtime.handleEvent(event, startedAt);
        }
      },
      () => {
        loading = undefined;
        if (request === generation && owner.isConnected) {
          clearPending();
          showToast({ severity: "error", message: t("presence.card.loadFailed") });
        }
      },
    );
  };

  return {
    dismiss,
    synchronize: () => runtime?.sync(),
    connect() {
      const stops = ["pointerover", "pointerout", "focusin", "focusout", "click", "keydown"].map(
        (type) => listen(owner.hostElement, type, handleEvent),
      );
      return () => {
        stops.forEach((stop) => stop());
        dismiss();
        runtime?.dispose();
        runtime = undefined;
      };
    },
  };
}
