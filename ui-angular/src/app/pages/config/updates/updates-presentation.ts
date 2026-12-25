import { DestroyRef, inject, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import type { ConfigPageId } from "@ui/pages/config/config-sections.ts";
import type { UpdatesCommandPresentation } from "@ui/pages/config/updates-types.ts";

/**
 * What the config page knows about gateway updates: whether one blocks edits, the status read of
 * the updates page, and until when a command may still report back to it.
 */
export function createConfigUpdatesPresentation(context: ApplicationContext) {
  let client: GatewayBrowserClient | null = null;
  let presentation = Promise.withResolvers<void>();
  const read = signal<Promise<boolean> | null>(null);

  function retire() {
    presentation.resolve();
    presentation = Promise.withResolvers<void>();
  }
  const stop = context.router.subscribe(retire);
  inject(DestroyRef).onDestroy(() => {
    stop();
    retire();
  });

  function readStatus() {
    const completion = context.overlays.refreshUpdateStatus();
    // The view shows a failure. Without a view it must not count as unhandled.
    completion.catch(() => undefined);
    return completion;
  }

  return {
    busy(this: void): boolean {
      const update = context.overlays.snapshot;
      return update.updateRunning || update.updateReconciliationPending;
    },
    /** The automatic read. Null once the user asked for one, which reports to its own command. */
    read: read.asReadonly(),
    refresh(this: void): Promise<boolean> {
      read.set(null);
      return context.overlays.refreshUpdateStatus();
    },
    captureCommandPresentation(this: void): UpdatesCommandPresentation {
      const captured = presentation;
      return { retired: captured.promise, isCurrent: () => captured === presentation };
    },
    reset() {
      retire();
      client = null;
      read.set(null);
    },
    synchronize(pageId: ConfigPageId) {
      const { snapshot } = context.gateway;
      const next =
        pageId === "updates" && canCallGatewayMethod(snapshot, "update.status", "operator.admin")
          ? snapshot.client
          : null;
      if (next !== client) {
        client = next;
        read.set(next ? readStatus() : null);
      }
    },
  };
}

export type ConfigUpdatesPresentation = ReturnType<typeof createConfigUpdatesPresentation>;
