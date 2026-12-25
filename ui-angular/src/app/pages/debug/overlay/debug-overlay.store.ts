import {
  DestroyRef,
  inject,
  Injectable,
  signal,
  untracked,
  type WritableSignal,
} from "@angular/core";
import type { SystemInfoResult } from "@ui/../../packages/gateway-protocol/src/index.js";
import type { SessionsListResult } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import type { GatewayStatusSample, GatewayStatusSnapshot } from "@ui/components/gateway-vitals.ts";
import {
  createGatewayConnectionLifecycle,
  type GatewayConnectionScope,
} from "@ui/lib/gateway-connection-lifecycle.ts";
import {
  loadCommandLaneDiagnostics,
  type CommandLaneDiagnostics,
} from "@ui/lib/gateway-diagnostics.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  canReadSystemInfo,
  readSystemInfo,
  SYSTEM_INFO_POLL_INTERVAL_MS,
} from "@ui/lib/system-info.ts";
import type { DebugOverlaySectionId } from "@ui/pages/debug/debug-overlay-loading.ts";
import { isDocumentVisible } from "../../../core/adapters/visible-interval";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

const HISTORY_LIMIT = 90;

export type DebugOverlayStatus = GatewayStatusSnapshot & {
  readonly pingMs: number;
  readonly sampledAt: number;
  readonly disks?: SystemInfoResult["disks"];
  readonly uptimeMs?: number;
};
export type DebugOverlaySample = GatewayStatusSample<DebugOverlayStatus>;

/** The events come from the log of the gateway, so there is nothing to read for them. */
type ReadSectionId = Exclude<DebugOverlaySectionId, "events">;
type SectionValues = {
  lanes: CommandLaneDiagnostics;
  status: DebugOverlayStatus;
  "active-runs": SessionsListResult;
};
export type DebugOverlaySectionState<T> =
  | { readonly status: "loading" }
  /** Without permission, without a connection, or the last read failed. */
  | { readonly status: "unavailable" }
  | { readonly status: "ready"; readonly value: T };

type Sections = {
  readonly [Id in ReadSectionId]: WritableSignal<DebugOverlaySectionState<SectionValues[Id]>>;
};
type Loaders = {
  readonly [Id in ReadSectionId]: (
    scope: GatewayConnectionScope,
    gateway: ApplicationGateway,
    signal: AbortSignal,
  ) => Promise<SectionValues[Id]>;
};

const LOADERS: Loaders = {
  lanes: ({ client }, _gateway, signal) => loadCommandLaneDiagnostics(client, signal),
  status: async (_scope, gateway, signal) => {
    const sample = await readSystemInfo(gateway, signal);
    return { ...sample.value, pingMs: sample.roundTripMs, sampledAt: sample.at };
  },
  "active-runs": ({ client }, _gateway, signal) =>
    client.request<SessionsListResult>(
      "sessions.list",
      { activeOnly: true, archived: "all", includeGlobal: true, includeUnknown: true },
      { signal },
    ),
};
const SECTION_IDS = ["lanes", "status", "active-runs"] as const satisfies readonly ReadSectionId[];

const section = <Id extends ReadSectionId>() =>
  signal<DebugOverlaySectionState<SectionValues[Id]>>({ status: "loading" });

function isAllowed(id: ReadSectionId, snapshot: ApplicationGateway["snapshot"]): boolean {
  switch (id) {
    case "status":
      return canReadSystemInfo(snapshot);
    case "lanes":
      return hasOperatorReadAccess(snapshot.hello?.auth ?? null);
    case "active-runs":
      return true;
  }
}

/**
 * How busy the gateway is, read every ten seconds while the document is visible. The small overlay
 * reads the status alone. A read that is still under way holds back only its own section, and what
 * was read stays until the connection changes.
 */
@Injectable()
export class DebugOverlayStore {
  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  private readonly lifecycle = createGatewayConnectionLifecycle(this.gateway.snapshot);
  private readonly requests = new Map<ReadSectionId, AbortController>();
  private readonly samples = signal<readonly DebugOverlaySample[]>([]);
  private timer: ReturnType<typeof setInterval> | undefined;
  private minimized: boolean | undefined;

  private readonly sections: Sections = {
    lanes: section<"lanes">(),
    status: section<"status">(),
    "active-runs": section<"active-runs">(),
  };

  readonly lanes = this.sections.lanes.asReadonly();
  readonly status = this.sections.status.asReadonly();
  readonly activeRuns = this.sections["active-runs"].asReadonly();
  readonly history = this.samples.asReadonly();
  /** False while the gateway is away. */
  readonly connected = signal(this.lifecycle.capture() !== null);

  constructor() {
    const synchronize = () => this.synchronize();
    const stopGateway = this.gateway.subscribe(synchronize);
    const stopVisibility = listen(document, "visibilitychange", synchronize);
    this.reset();
    inject(DestroyRef).onDestroy(() => {
      stopGateway();
      stopVisibility();
      this.stopPolling();
      this.abort();
      this.lifecycle.dispose();
    });
  }

  /** Starts to read what the overlay shows in this size. */
  show(minimized: boolean): void {
    this.minimized = minimized;
    this.synchronize();
  }

  private synchronize(): void {
    if (this.minimized === undefined) {
      return;
    }
    const { snapshot } = this.gateway;
    const changed = this.lifecycle.transition(snapshot);
    if (changed) {
      this.reset();
    }
    for (const id of SECTION_IDS) {
      if (!isAllowed(id, snapshot)) {
        this.requests.get(id)?.abort();
        this.requests.delete(id);
        this.sections[id].set({ status: "unavailable" });
      }
    }
    const statusAllowed = isAllowed("status", snapshot);
    if (!statusAllowed) {
      this.samples.set([]);
    }
    if (!isDocumentVisible() || !this.lifecycle.capture() || (this.minimized && !statusAllowed)) {
      this.stopPolling();
      return;
    }
    const starting = this.timer === undefined;
    this.startPolling();
    if (starting || changed) {
      this.refresh();
    }
  }

  private refresh(): void {
    const scope = this.lifecycle.capture();
    if (!scope || !isDocumentVisible()) {
      return;
    }
    for (const id of SECTION_IDS) {
      if (
        !this.requests.has(id) &&
        (id === "status" || !this.minimized) &&
        isAllowed(id, this.gateway.snapshot)
      ) {
        void this.read(id, scope);
      }
    }
  }

  private async read<Id extends ReadSectionId>(
    id: Id,
    scope: GatewayConnectionScope,
  ): Promise<void> {
    const controller = new AbortController();
    this.requests.set(id, controller);
    const current = () => !controller.signal.aborted && this.lifecycle.isCurrent(scope);
    try {
      const value = await LOADERS[id](scope, this.gateway, controller.signal);
      if (current()) {
        this.sections[id].set({ status: "ready", value });
        if (id === "status") {
          this.record();
        }
      }
    } catch {
      if (current()) {
        this.sections[id].set({ status: "unavailable" });
      }
    } finally {
      if (this.requests.get(id) === controller) {
        this.requests.delete(id);
      }
    }
  }

  /** Adds the status to the history. The next read comes a full interval after it. */
  private record(): void {
    const state = untracked(this.status);
    if (state.status !== "ready") {
      return;
    }
    const { value } = state;
    this.samples.update((samples) =>
      samples.at(-1)?.at === value.sampledAt
        ? samples
        : [...samples.slice(1 - HISTORY_LIMIT), { at: value.sampledAt, status: value }],
    );
    this.stopPolling();
    if (isDocumentVisible()) {
      this.startPolling();
    }
  }

  private reset(): void {
    this.abort();
    this.samples.set([]);
    const connected = this.lifecycle.capture() !== null;
    this.connected.set(connected);
    for (const id of SECTION_IDS) {
      this.sections[id].set({ status: connected ? "loading" : "unavailable" });
    }
  }

  private abort(): void {
    for (const controller of this.requests.values()) {
      controller.abort();
    }
    this.requests.clear();
  }

  private startPolling(): void {
    this.timer ??= setInterval(() => this.refresh(), SYSTEM_INFO_POLL_INTERVAL_MS);
  }

  private stopPolling(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
