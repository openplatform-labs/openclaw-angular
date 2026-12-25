import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import { serializeSidebarEntry } from "@ui/app-navigation.ts";
import { routeIdFromPath } from "@ui/app-route-paths.ts";
import { DASHBOARDS_DISPLAY_DEFAULTS } from "@ui/app/settings-contract.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { SessionListSnapshot } from "@ui/lib/sessions/index.ts";
import { dashboardSessionListQuery } from "@ui/lib/sessions/session-requests.ts";
import type {
  DashboardGalleryFilters,
  DashboardsRouteData,
} from "@ui/pages/dashboards/gallery-filters.ts";
import {
  type DashboardReturnRequest,
  forgetDashboardReturn,
  readDashboardReturn,
  rememberDashboardReturn,
} from "@ui/pages/dashboards/gallery-return.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { DashboardsView } from "./dashboards-view";
import { dashboardsRouteData, type GalleryHandlers } from "./gallery-data";

const railPin = (key: string) => serializeSidebarEntry({ type: "session", key, rail: true });

/** The sessions that have a dashboard. Port of ui/src/pages/dashboards/dashboards-page.tsx. */
@Component({
  selector: "openclaw-dashboards-page",
  imports: [DashboardsView],
  template: `
    <app-dashboards-view
      [data]="data()"
      [filters]="filters()"
      [returnEntry]="returnEntry()"
      [handlers]="handlers()"
      [gatewaySnapshot]="gateway.snapshot()"
      (retry)="retry()"
    />
  `,
  styles: ":host { display: contents; }",
  host: { "(focusin)": "focusMoved($event.target)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardsPage {
  readonly routeId = input.required<string>();

  protected readonly gateway = inject(GatewayService);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly initialReturn = readDashboardReturn(this.context);

  protected readonly returnEntry = signal<DashboardReturnRequest | undefined>(
    this.initialReturn?.entry,
  );
  protected readonly filters = signal<DashboardGalleryFilters>({
    query: "",
    ownerIds: [],
    ...(loadSettings().dashboardsDisplay ?? DASHBOARDS_DISPLAY_DEFAULTS),
    ...this.initialReturn?.filters,
  });

  private scope = dashboardSessionListQuery(this.context.agentSelection.state.scopeId);
  private stopList: (() => void) | undefined;
  private readonly snapshot = signal(this.context.sessions.listSnapshot(this.scope));
  private readonly agents = storeSignal(
    this.context.agents,
    () => this.context.agents.state.agentsList,
    { equal: Object.is },
  );
  /** Another scope keeps showing the previous dashboards until its own are there. */
  protected readonly data = linkedSignal<
    { snapshot: SessionListSnapshot; agents: unknown },
    DashboardsRouteData
  >({
    source: () => ({ snapshot: this.snapshot(), agents: this.agents() }),
    computation: ({ snapshot }, previous) =>
      !snapshot.result && !snapshot.error && previous?.value.result
        ? previous.value
        : untracked(() => dashboardsRouteData(this.context, snapshot)),
  }).asReadonly();

  private readonly sidebarEntries = storeSignal(
    this.context.navigation,
    () => this.context.navigation.snapshot.sidebarEntries,
    { equal: Object.is },
  );
  protected readonly handlers = computed((): GalleryHandlers => {
    const entries = this.sidebarEntries();
    return {
      ...this.actions,
      isPinned: (key) => entries.includes(railPin(key)),
    };
  });

  private readonly actions: GalleryHandlers = {
    onFilterChange: (change) => {
      this.forgetReturn();
      this.filters.update((filters) => ({ ...filters, ...change }));
      if (change.view || change.sort || change.group) {
        const { view, sort, group } = this.filters();
        patchSettings({ dashboardsDisplay: { view, sort, group } });
      }
    },
    onNavigate: (...target) => this.context.navigateAndWait(...target).catch(() => undefined),
    onOpenEntry: (key, link) => rememberDashboardReturn(this.context, this.filters(), key, link),
    onReturnComplete: (entry, outcome) => {
      if (entry !== untracked(this.returnEntry)) {
        return;
      }
      if (entry && outcome === "unavailable") {
        forgetDashboardReturn(this.context, entry);
      }
      this.returnEntry.set(undefined);
    },
    onTogglePin: (key) => {
      const entry = railPin(key);
      const { sidebarEntries } = this.context.navigation.snapshot;
      this.context.navigation.update({
        sidebarEntries: sidebarEntries.includes(entry)
          ? sidebarEntries.filter((value) => value !== entry)
          : [...sidebarEntries, entry],
      });
    },
  };

  constructor() {
    const { context } = this;
    this.followList();
    const stops = [
      context.agentSelection.subscribe(() => this.synchronizeScope()),
      listen(globalThis, "popstate", () => this.historyMoved()),
    ];
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      this.stopList?.();
    });
    this.synchronizeScope();
  }

  protected retry(): void {
    void this.context.sessions.refreshList({ ...this.scope, force: true });
  }

  /** The place to return to counts until the person goes elsewhere in the gallery. */
  protected focusMoved(target: EventTarget | null): void {
    const entry = readDashboardReturn(this.context)?.entry;
    if (
      entry &&
      !(
        target instanceof HTMLAnchorElement &&
        target.closest("[data-dashboard-session]")?.getAttribute("data-dashboard-session") ===
          entry.key
      )
    ) {
      forgetDashboardReturn(this.context, entry);
      this.returnEntry.set(undefined);
    }
  }

  private forgetReturn(): void {
    forgetDashboardReturn(this.context);
    this.returnEntry.set(undefined);
  }

  private followList(): void {
    const { scope } = this;
    const { sessions } = this.context;
    let current = true;
    const stop = sessions.subscribeList(scope, () => {
      if (current) {
        this.listPublished();
      }
    });
    this.stopList = () => {
      current = false;
      stop();
    };
    this.listPublished();
  }

  /** Loads what is missing: the list itself, or its next page. */
  private listPublished(): void {
    const { gateway, sessions } = this.context;
    const snapshot = sessions.listSnapshot(this.scope);
    this.snapshot.set(snapshot);
    const { pagination } = snapshot;
    if (snapshot.loading || snapshot.error) {
      return;
    }
    if (pagination?.hasMore) {
      void sessions.refreshList({
        ...this.scope,
        append: true,
        offset: pagination.nextOffset ?? pagination.count,
      });
    } else if (!snapshot.result && gateway.snapshot.phase === "connected") {
      void sessions.refreshList(this.scope);
    }
  }

  private synchronizeScope(): void {
    const next = dashboardSessionListQuery(this.context.agentSelection.state.scopeId);
    if (next.agentId === this.scope.agentId) {
      return;
    }
    this.forgetReturn();
    this.scope = next;
    this.stopList?.();
    this.followList();
  }

  /** Back and Forward can stay on this page. */
  private historyMoved(): void {
    if (routeIdFromPath(globalThis.location.pathname, this.context.basePath) !== "dashboards") {
      return;
    }
    const returning = readDashboardReturn(this.context);
    this.filters.update((filters) => ({
      ...filters,
      query: returning?.filters.query ?? "",
      ownerIds: returning?.filters.ownerIds ?? [],
    }));
    this.returnEntry.set(returning?.entry ?? null);
  }
}
