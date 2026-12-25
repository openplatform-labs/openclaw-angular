import { computed, signal, untracked, type Signal } from "@angular/core";
import type { SessionProcessSummary } from "@openclaw/gateway-protocol/schema/session-processes";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { canPresentGatewayMethod } from "@ui/lib/gateway-methods.ts";
import type { ProcessesPanelData, ProcessIdentity } from "@ui/pages/chat/processes-panel-data.ts";
import type { AdapterOptions } from "../../../core/adapters/owner-context";
import { createPanelRead, type PanelRead } from "./panel-read";

/** The list is known, or it is known that there is none. */
export function isProcessesPresentationReady(
  owner: ProcessesPanelData | undefined,
  gateway: ApplicationGatewaySnapshot | undefined,
): boolean {
  if (owner?.pendingRead) {
    return false;
  }
  if (
    gateway?.hello &&
    !canPresentGatewayMethod(gateway, "sessions.processes.list", "operator.read")
  ) {
    return true;
  }
  const snapshot = owner?.snapshot;
  return Boolean(snapshot?.hasResult || snapshot?.errorKind);
}

export type ProcessStop = {
  readonly stopping: Signal<boolean>;
  stop(): Promise<void>;
};

export type ProcessesPresentation = PanelRead & {
  /** Another value means another session or connection. */
  readonly scope: Signal<unknown>;
  createStop(row: () => ProcessIdentity): ProcessStop;
};

/**
 * What the views of the processes of a session share: whether a read runs or failed, and a stop
 * that shows at once and is taken back when the gateway refuses. `retainRows` keeps the rows of
 * the last read when the next one fails.
 */
export function createProcessesPresentation(
  source: () => ProcessesPanelData | undefined,
  retainRows = false,
  options?: AdapterOptions,
): ProcessesPresentation {
  const scope = computed(
    () => {
      const owner = source();
      return owner
        ? { owner, retired: owner.retired, connectionRetired: owner.connectionRetired }
        : undefined;
    },
    {
      equal: (a, b) =>
        a?.owner === b?.owner &&
        a?.retired === b?.retired &&
        a?.connectionRetired === b?.connectionRetired,
    },
  );
  const isCurrent = (view: NonNullable<ReturnType<typeof scope>>) =>
    untracked(() => {
      const owner = source();
      return (
        view.owner === owner &&
        view.retired === owner?.retired &&
        view.connectionRetired === owner?.connectionRetired
      );
    });
  const read = createPanelRead(
    scope,
    () => source()?.pendingRead ?? null,
    (view, admitted) =>
      view?.connectionRetired &&
      Promise.race([admitted ?? Promise.resolve(), view.retired, view.connectionRetired]).then(
        () => {
          const { snapshot } = view.owner;
          if (isCurrent(view) && snapshot.readError && (!retainRows || !snapshot.rows.length)) {
            throw new Error(snapshot.readError);
          }
        },
      ),
    options,
  );
  const stops = signal(0);

  return {
    ...read,
    pending: computed(() => read.pending() || stops() > 0),
    scope,
    createStop(row) {
      const presentation = computed(() => {
        const view = scope();
        return view?.connectionRetired
          ? { ...view, connectionRetired: view.connectionRetired, saving: signal(false) }
          : undefined;
      });
      return {
        stopping: computed(
          () =>
            Boolean(presentation()?.saving()) ||
            Boolean(source()?.snapshot.stopping.has(row().instanceId)),
        ),
        async stop() {
          const view = untracked(presentation);
          const target = untracked(row);
          if (!view || !isCurrent(view)) {
            return;
          }
          const admitted = view.owner.stop(target);
          view.saving.set(true);
          stops.update((count) => count + 1);
          try {
            await Promise.race([admitted, view.retired, view.connectionRetired]);
            if (isCurrent(view)) {
              read.refresh();
            }
          } catch (error) {
            if (isCurrent(view) && !view.owner.snapshot.readError) {
              view.owner.reportStopError(target, error);
            }
          } finally {
            view.saving.set(false);
            stops.update((count) => count - 1);
          }
        },
      };
    },
  };
}

/** The details show what runs now. */
export function runningProcesses(
  rows: readonly SessionProcessSummary[],
): readonly SessionProcessSummary[] {
  return rows.filter((row) => row.status === "running");
}
