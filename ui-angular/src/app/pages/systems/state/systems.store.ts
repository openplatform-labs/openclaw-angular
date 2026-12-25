import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { DESKTOP_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { formatTimeAgo } from "@ui/lib/format.ts";
import type { PageReadResult } from "@ui/lib/page-request.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  createSystems,
  SYSTEMS_OVERVIEW_ID,
  type Systems,
  type SystemsSortMode,
  type SystemsStatusFilter,
} from "@ui/pages/systems/systems-state.ts";
import type { SystemsRangeId } from "@ui/pages/systems/systems-telemetry.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { buildSystemsFleet, type SystemsReadings } from "./systems-fleet-model";
import {
  isSshMachine,
  rawIdentifier,
  systemKindLabel,
  systemName,
  systemStatus,
} from "./systems-labels";
import { buildSystemsMachine, describeSystemsScreen } from "./systems-machine-model";
import { buildSystemsSidebar } from "./systems-sidebar-model";

const REFRESH_MS = 15_000;

/** The embedded remote desktop, which handles toggle requests for the machine it shows. */
export type SystemsDesktopPanel = { handleToggleRequest(event: Event): void };

/**
 * Signals over the ui/src systems controller, shared by the page and its sidebar panel. The
 * selection, filters and last inventory outlive a visit. Requests, gateway events and polling
 * run only while a page is presented; see bindPresentation.
 */
@Injectable({ providedIn: "root" })
export class SystemsStore {
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly config = storeSignal(
    this.context.runtimeConfig,
    () => this.context.runtimeConfig,
  );
  private readonly revision = signal(0);

  private scopeKey = 0;
  private stopController: () => void = () => {};
  private readonly controller = signal(this.createController());

  private inventoryRead: Promise<PageReadResult> | null = null;
  private readonly inventoryFailure = signal<PageReadResult>(null);
  private readonly enableOperation = signal<object | null>(null);
  private readonly presentedState = signal(false);
  private desktopPanel: SystemsDesktopPanel | undefined;
  private stopDesktopToggle: (() => void) | undefined;
  private readonly poll = createVisiblePoll(REFRESH_MS, () => this.tick());

  readonly presented = this.presentedState.asReadonly();
  /** False once another account or gateway took over; show the loading text then. */
  readonly current = this.read((systems) => systems.current());
  readonly connected = this.read((systems) => systems.connected());
  readonly client = this.read((systems) => systems.context.gateway.snapshot.client);
  /** Null until the first inventory arrived; kept through failed refreshes and reconnects. */
  readonly inventory = this.read(({ state }) => state.inventory);
  readonly rows = this.read(({ state }) => state.rows);
  readonly selectedId = this.read(({ state }) => state.selectedId);
  readonly overviewSelected = this.read((systems) => systems.overviewSelected());
  /** Undefined for the overview, and for a selected device that is no longer listed. */
  readonly selected = this.read((systems) => systems.selected());
  readonly query = this.read(({ state }) => state.query);
  readonly sortMode = this.read(({ state }) => state.sortMode);
  readonly statusFilter = this.read(({ state }) => state.statusFilter);
  readonly range = this.read(({ state }) => state.range);
  readonly sampledAtMs = this.read((systems) => systems.sampledAtMs());

  readonly inventoryPending = this.read((systems) => systems.loading());
  /** Failure of the last inventory read; a new read clears it. Retry with refresh("manual"). */
  readonly inventoryError = computed(() => {
    const failure = this.inventoryFailure();
    return failure && formatUiError(failure.error);
  });
  /** Failed device or host readings; the inventory itself is still valid. */
  readonly readingErrors = computed(() => Object.values(this.inventory()?.errors ?? {}));
  readonly historyError = this.read(({ state }) => state.historyError);
  readonly telemetryLoading = this.read((systems) => {
    const row = systems.selected();
    return row !== undefined && systems.telemetryLoading(row);
  });

  readonly desktopAvailable = this.read((systems) => systems.desktopAvailable());
  readonly canViewScreen = this.read((systems) => systems.canViewScreen(systems.selected()));
  readonly screenRequested = this.read(({ state }) => state.screenOpen);
  /** Mount the remote desktop only while this is true. */
  readonly screenVisible = computed(
    () => this.presented() && this.screenRequested() && this.canViewScreen(),
  );
  readonly canEnableHostDesktop = this.read((systems) => systems.canEnableHostDesktop());
  readonly enablingHostDesktop = computed(() => this.enableOperation() !== null);
  /** Also true when enabling goes on after the page stopped showing its progress. */
  readonly hostDesktopBusy = this.read((systems) => systems.desktopSetupBusy());
  readonly hostDesktopError = this.read(({ state }) => state.desktopSetupError);

  /** Moves on with every publication, so ages and chart ranges follow each poll. */
  private readonly now = computed(() => {
    this.revision();
    return Date.now();
  });
  private readonly readings = computed((): SystemsReadings => {
    this.revision();
    const systems = this.controller();
    return {
      history: (id) => systems.telemetryHistory(id),
      gatewaySampledAtMs: this.sampledAtMs(),
      range: this.range(),
      now: this.now(),
    };
  });

  readonly sidebar = computed(() =>
    buildSystemsSidebar(this.rows(), {
      query: this.query(),
      sortMode: this.sortMode(),
      statusFilter: this.statusFilter(),
      selectedId: this.selectedId(),
    }),
  );
  readonly fleet = computed(() => buildSystemsFleet(this.rows(), this.readings()));
  readonly machine = computed(() => {
    const row = this.selected();
    this.revision();
    return row
      ? buildSystemsMachine(
          row,
          this.readings(),
          untracked(() => this.context.gateway.snapshot.hello?.server?.version),
        )
      : null;
  });
  readonly screen = computed(() => {
    const row = this.selected();
    this.revision();
    const config = this.config();
    const systems = this.controller();
    return row
      ? describeSystemsScreen(row, {
          canView: this.canViewScreen() && this.presented(),
          connected: this.connected(),
          hostDesktopEnabled: systems.hostDesktopEnabled(),
          canPatchConfig: config.canPatch === true,
          accessDenied: systems.desktopAccessDenied(),
        })
      : null;
  });
  readonly title = computed(() => {
    const row = this.selected();
    return this.overviewSelected() || this.inventory() === null
      ? t("systems.overview")
      : row
        ? systemName(row)
        : t("systems.missingTitle");
  });
  /** Line under the title. `status` and `kind` are set only for a machine that reports. */
  readonly subtitle = computed(() => {
    const plain = (text: string) => ({ text, status: null, kind: null });
    if (!this.connected()) {
      return plain(t("systems.offlineGateway"));
    }
    if (this.overviewSelected()) {
      return { text: t("systems.liveHint"), status: "available" as const, kind: null };
    }
    const row = this.selected();
    if (!row) {
      return plain(this.inventory() === null ? "" : t("systems.missingHint"));
    }
    if (isSshMachine(row)) {
      return plain(t("systems.sshCommands"));
    }
    const observed =
      row.environment.id === "gateway" ? this.sampledAtMs() : row.node?.hostStats?.updatedAtMs;
    const sampled =
      observed === null || observed === undefined
        ? null
        : t("systems.sampled", { time: formatTimeAgo(this.now() - observed) });
    return {
      text: [systemStatus(row), sampled].filter(Boolean).join(" · "),
      status: row.environment.status,
      kind: systemKindLabel(row),
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.setPresented(false);
      this.stopController();
    });
  }

  /**
   * Ties the store to a page: it works while `presented` is true and stops when the page's
   * injection context is destroyed. Call it once, from the page and not from the sidebar.
   */
  bindPresentation(presented: () => boolean = () => true, options?: AdapterOptions): void {
    const injector = adapterInjector(this.bindPresentation, options);
    effect(
      () => {
        const next = presented();
        untracked(() => this.setPresented(next));
      },
      { injector },
    );
    injector.get(DestroyRef).onDestroy(() => this.setPresented(false));
  }

  select(id: string): void {
    this.act((systems) => systems.select(id));
  }

  selectOverview(): void {
    this.select(SYSTEMS_OVERVIEW_ID);
  }

  setQuery(query: string): void {
    this.act((systems) => systems.updatePresentation({ query }));
  }

  setSortMode(sortMode: SystemsSortMode): void {
    this.act((systems) => systems.updatePresentation({ sortMode }));
  }

  setStatusFilter(statusFilter: SystemsStatusFilter): void {
    this.act((systems) => systems.updatePresentation({ statusFilter }));
  }

  setRange(range: SystemsRangeId): void {
    this.act((systems) => systems.setRange(range));
  }

  setScreenOpen(screenOpen: boolean): void {
    this.act((systems) => systems.updatePresentation({ screenOpen }));
  }

  /** "manual" also bypasses the shared host reading's cache. */
  refresh(intent: "automatic" | "manual" = "manual"): Promise<void> {
    return this.act((systems) => systems.refresh(intent));
  }

  retryHistory(): void {
    this.act((systems) => systems.retryHistory());
  }

  /** Turns on `desktop.host.enabled` for the Gateway host. Does nothing if not allowed. */
  async enableHostDesktop(): Promise<void> {
    const operation = this.act((systems) => systems.enableHostDesktop());
    if (!operation) {
      return;
    }
    this.enableOperation.set(operation);
    await Promise.race([operation.completion, operation.retired]);
    this.enableOperation.update((active) => (active === operation ? null : active));
  }

  /** Resolves to whether the identifier reached the clipboard. */
  copyIdentifier(id: string): Promise<boolean> {
    return copyToClipboard(rawIdentifier(id));
  }

  /** Registers the mounted remote desktop. Returns its release function. */
  attachDesktopPanel(panel: SystemsDesktopPanel): () => void {
    this.desktopPanel = panel;
    return () => {
      if (this.desktopPanel === panel) {
        this.desktopPanel = undefined;
      }
    };
  }

  private setPresented(presented: boolean): void {
    if (presented === untracked(this.presentedState)) {
      return;
    }
    if (presented && this.scopeKey !== gatewayPresentationScope(this.context.gateway).key) {
      // Another account or gateway since this controller was made: start with fresh choices.
      this.stopController();
      this.controller.set(this.createController());
    }
    this.presentedState.set(presented);
    this.act((systems) => systems.setPresented(presented));
    if (presented) {
      this.stopDesktopToggle = listen(window, DESKTOP_PANEL_TOGGLE_EVENT, (event) =>
        this.toggleDesktop(event),
      );
      this.poll.start();
    } else {
      this.poll.stop();
      this.stopDesktopToggle?.();
      this.stopDesktopToggle = undefined;
    }
  }

  private tick(): void {
    this.act((systems) => {
      void (systems.needsInventoryRefresh() ? systems.refresh() : systems.refreshTelemetry());
    });
  }

  private toggleDesktop(event: Event): void {
    const systems = untracked(this.controller);
    if (!systems.current() || !(event instanceof CustomEvent)) {
      return;
    }
    const detail = isRecord(event.detail) ? event.detail : {};
    const environmentId =
      typeof detail["environmentId"] === "string" ? detail["environmentId"] : undefined;
    const close = detail["open"] === false;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (this.desktopPanel && (close || environmentId === systems.state.selectedId)) {
      this.desktopPanel.handleToggleRequest(event);
    } else if (close) {
      this.setScreenOpen(false);
    } else if (environmentId) {
      this.select(environmentId);
      this.setScreenOpen(true);
      if (!systems.state.rows.some((row) => row.environment.id === environmentId)) {
        void this.refresh("automatic");
      }
    }
  }

  private createController(): Systems {
    this.scopeKey = gatewayPresentationScope(this.context.gateway).key;
    const systems = createSystems(this.context);
    this.stopController = systems.subscribe(() => this.publish(systems));
    return systems;
  }

  /** The controller mutates its state in place, also in calls that do not notify. */
  private publish(systems: Systems): void {
    if (systems !== untracked(this.controller)) {
      return;
    }
    const read = systems.inventoryRead;
    if (read !== this.inventoryRead) {
      this.inventoryRead = read;
      this.inventoryFailure.set(null);
      void read?.then((result) => {
        if (this.inventoryRead === read) {
          this.inventoryFailure.set(result);
        }
      });
    }
    this.revision.update((value) => value + 1);
  }

  private act<T>(action: (systems: Systems) => T): T {
    return untracked(() => {
      const systems = this.controller();
      try {
        return action(systems);
      } finally {
        this.publish(systems);
      }
    });
  }

  private read<T>(select: (systems: Systems) => T): Signal<T> {
    return computed(() => {
      this.revision();
      this.config();
      const systems = this.controller();
      return untracked(() => select(systems));
    });
  }
}
