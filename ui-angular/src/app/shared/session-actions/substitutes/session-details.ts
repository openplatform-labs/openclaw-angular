import { computed, DestroyRef, inject, signal, untracked } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type {
  SessionCapability,
  SessionRowObservation,
} from "@ui/lib/sessions/session-capability.ts";

type DetailScope = { sessions: Pick<SessionCapability, "observeRow" | "describe"> };
type DetailRow = Pick<GatewaySessionRow, "key" | "sessionId" | "rowMode" | "agentId">;
type DetailBinding = {
  matches: () => boolean;
  dispose: () => void;
  row: () => GatewaySessionRow | null;
};

/**
 * Signal version of ui/src/components/session-details.ts: loads the full row of a session whose
 * list row is compact, and follows it for as long as the session and the connection stay the same.
 */
export function createSessionDetails<Scope extends DetailScope>(options: {
  captureScope: () => Scope | null;
  isCurrent: (scope: Scope) => boolean;
  row: () => DetailRow | undefined;
  agentId: (row: DetailRow, scope: Scope) => string;
}) {
  const receipt = signal<{ binding: DetailBinding; error?: string } | null>(null);
  const readKey = computed((): DetailBinding | null => receipt()?.binding ?? null);
  const rowRevision = signal(0);
  const rowChanged = () => rowRevision.update((value) => value + 1);
  let loading = false;
  let activeBinding: DetailBinding | undefined;

  const release = () => {
    activeBinding?.dispose();
    activeBinding = undefined;
    loading = false;
  };
  const reset = () => {
    const hadBinding = activeBinding !== undefined;
    release();
    receipt.set(null);
    if (hadBinding) {
      rowChanged();
    }
  };
  inject(DestroyRef).onDestroy(release);

  function synchronize() {
    if (untracked(() => activeBinding?.matches())) {
      return;
    }
    reset();
    untracked(bind);
  }

  function bind() {
    const row = options.row();
    const scope = row && options.captureScope();
    if (!row || !scope) {
      return;
    }
    const { key, sessionId } = row;
    const agentId = options.agentId(row, scope);
    let observation: SessionRowObservation | null = null;
    const binding: DetailBinding = {
      matches: () => {
        const selected = options.row();
        return (
          options.isCurrent(scope) &&
          observation?.isCurrent() !== false &&
          selected?.key === key &&
          selected.sessionId === sessionId
        );
      },
      dispose: () => observation?.dispose(),
      row: () =>
        observation?.row && observation.row.sessionId === sessionId ? observation.row : null,
    };
    const current = () => activeBinding === binding && untracked(binding.matches);
    const refresh = async () => {
      if (loading || !current()) {
        return;
      }
      loading = true;
      const previous = untracked(receipt);
      receipt.set(previous?.binding === binding ? previous : { binding });
      let error: string | undefined;
      try {
        if (observation?.isCurrent()) {
          const reconcile = observation.captureReconcile();
          const { session } = await scope.sessions.describe({ key, agentId });
          if (current()) {
            reconcile(session ?? undefined);
          }
        }
      } catch (failure) {
        error = formatUiError(failure);
      }
      if (current()) {
        loading = false;
        receipt.set({ binding, error });
      }
    };
    activeBinding = binding;
    observation = scope.sessions.observeRow(
      { key, agentId },
      () => {
        if (current()) {
          rowChanged();
        }
      },
      { onInvalidate: () => void refresh() },
    );
    rowChanged();
    if (row.rowMode) {
      void refresh();
    }
  }

  return {
    /** Throws the error of the last read, if it failed. Tracked. */
    read(this: void): void {
      const error = receipt()?.error;
      if (error) {
        throw new Error(error);
      }
    },
    readKey,
    reset,
    retry(this: void) {
      reset();
      synchronize();
    },
    synchronize,
    row(this: void): GatewaySessionRow | null {
      rowRevision();
      return activeBinding?.matches() ? activeBinding.row() : null;
    },
  };
}
