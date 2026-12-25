import { computed, DestroyRef, inject, Injectable, signal, untracked } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { loadCommandLaneDiagnostics, loadGatewayDiagnostics } from "@ui/lib/gateway-diagnostics.ts";
import { createPageRequest } from "@ui/lib/page-request.ts";
import { formatMissingOperatorReadScopeMessage } from "@ui/lib/permission-error.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { ManualRpc } from "./manual-rpc";
import type { PaneHistory } from "./pane-history";

const POLL_INTERVAL_MS = 3_000;

type Diagnostics = Awaited<ReturnType<typeof loadGatewayDiagnostics>>;
export type DebugData = Omit<Diagnostics, "status" | "health"> & {
  readonly status: Diagnostics["status"] | null;
  readonly health: Diagnostics["health"] | null;
};

const NO_DATA: DebugData = {
  status: null,
  health: null,
  models: [],
  heartbeat: null,
  lanes: [],
  dynamic: null,
};

/**
 * What the gateway says about itself. The snapshots are read on opening and on demand; the
 * heartbeat and the lanes also every three seconds while the page is visible.
 */
@Injectable()
export class DebugPageStore {
  private readonly application = inject(APPLICATION_CONTEXT);
  private readonly values = signal(NO_DATA);
  private readonly readError = signal<string | null>(null);
  private readonly liveError = signal<string | null>(null);
  private readonly reading = signal(false);
  private loaded = false;
  private history: PaneHistory | undefined;

  private readonly poll = createVisiblePoll(POLL_INTERVAL_MS, () => void this.loadLive());
  private readonly page = createGatewayPage({
    onIdentityChange: () => {
      this.values.set(NO_DATA);
      this.readError.set(null);
      this.liveError.set(null);
      this.rpc.clear();
    },
    invalidateRequests: () => this.invalidate(),
    ensureInitialData: () => void this.refresh(),
    onSnapshot: () => {
      if (this.page.capture()) this.poll.start();
      else this.poll.stop();
    },
  });
  private agentId = this.application.settingsAgentSelection.state.selectedId;

  private readonly snapshots = createPageRequest(() => this.reading.set(this.snapshots.pending), {
    task: ([client, agentId]: [GatewayBrowserClient, string | null], { signal }) =>
      loadGatewayDiagnostics(client, agentId, signal),
    onComplete: (data) => {
      this.values.set(data);
      this.readError.set(null);
      this.liveError.set(null);
      this.loaded = true;
      this.history?.present();
    },
    onError: (error) => {
      this.readError.set(formatUiError(error));
      this.history?.cancel();
    },
  });
  private readonly live = createPageRequest(() => undefined, {
    task: async (client: GatewayBrowserClient, { signal }) => {
      const [heartbeat, lanes] = await Promise.all([
        client.request("last-heartbeat", {}, { signal }),
        loadCommandLaneDiagnostics(client, signal),
      ]);
      return { heartbeat, ...lanes };
    },
    onComplete: (data) => {
      this.values.update((values) => ({ ...values, ...data }));
      this.liveError.set(null);
    },
    onError: (error) => this.liveError.set(formatUiError(error)),
  });

  readonly rpc = new ManualRpc(this.page);
  /** Keeps what was read while the gateway is away or a read fails. */
  readonly data = this.values.asReadonly();
  readonly error = computed(() => this.readError() ?? this.liveError());
  /** The snapshots are being read. Live updates are quiet. */
  readonly pending = this.reading.asReadonly();
  readonly connected = this.page.connected;
  /** Away for longer than a short interruption. */
  readonly offline = computed(() => {
    const snapshot = this.page.snapshot();
    return Boolean(snapshot && snapshot.phase !== "connected" && snapshot.offlineStable);
  });
  readonly methods = computed(() =>
    (this.page.snapshot()?.hello?.features?.methods ?? []).toSorted(),
  );
  /** Newest first. An entry keeps its identity. */
  readonly events = storeSignal(
    {
      subscribe: (listener) => this.application.gateway.subscribeEventLog(listener),
    },
    () => [...this.application.gateway.eventLog],
  );

  constructor() {
    const stop = this.application.settingsAgentSelection.subscribe(({ selectedId }) => {
      if (selectedId === this.agentId) return;
      this.agentId = selectedId;
      this.values.update((values) => ({ ...values, models: [] }));
      this.page.invalidate();
      this.invalidate();
      void this.refresh();
    });
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.invalidate();
    });
  }

  /** Reads all snapshots again. */
  async refresh(): Promise<void> {
    const scope = this.page.capture();
    if (!scope || this.snapshots.pending) return;
    if (!this.canRead()) {
      this.history?.cancel();
      this.readError.set(formatMissingOperatorReadScopeMessage("gateway diagnostics"));
      return;
    }
    this.live.cancel();
    await this.snapshots.run([scope.client, this.agentId]);
  }

  /** Scroll positions, restored when the user comes back to this entry of the history. */
  attachHistory(history: PaneHistory | undefined): void {
    this.history = history;
    if (this.loaded) history?.present();
  }

  historyScope() {
    return { client: untracked(this.page.client), agent: this.agentId };
  }

  historyReady(): boolean {
    return this.loaded;
  }

  private async loadLive(): Promise<void> {
    const scope = this.page.capture();
    if (!scope || this.snapshots.pending || this.live.pending || !this.canRead()) return;
    await this.live.run(scope.client);
  }

  private canRead(): boolean {
    return hasOperatorReadAccess(untracked(this.page.snapshot)?.hello?.auth ?? null);
  }

  private invalidate(): void {
    this.snapshots.reset();
    this.live.cancel();
    this.loaded = false;
    this.history?.cancel();
    this.rpc.retire();
  }
}
