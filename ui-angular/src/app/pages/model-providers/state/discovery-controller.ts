import { DestroyRef, inject, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";

export type DiscoveryOwner = {
  client: GatewayBrowserClient | null;
  agentId: string | null;
};

type DiscoveryOptions = {
  canOpen: () => boolean;
  getOwner: () => DiscoveryOwner;
  onClose: () => void;
  onError: (error: unknown, phase: "loading" | "setup") => void;
};

/**
 * Whether model discovery is open, and for which connection. The view that hosts the setup screen
 * passes the `opened` value it was created for to `loaded` and `failed`.
 */
export function createModelProviderDiscovery(options: DiscoveryOptions) {
  const opened = signal<DiscoveryOwner | null>(null);
  let loading = false;

  function reset(): void {
    loading = false;
    opened.set(null);
  }
  inject(DestroyRef).onDestroy(reset);

  return {
    opened: opened.asReadonly(),
    get busy() {
      return opened() !== null;
    },
    open(): void {
      if (!options.canOpen() || opened()) {
        return;
      }
      const owner = options.getOwner();
      if (!owner.client) {
        return;
      }
      loading = true;
      opened.set(owner);
    },
    /** Dismisses it while it loads. */
    close: reset,
    /** Closes the loaded screen and reads the providers again. */
    finish(): void {
      reset();
      options.onClose();
    },
    cancelLoading(): void {
      if (loading) {
        reset();
      }
    },
    synchronize(): void {
      const { agentId } = options.getOwner();
      const owner = opened();
      if (owner && agentId !== null && agentId !== owner.agentId) {
        reset();
      }
    },
    loaded(owner: DiscoveryOwner): void {
      if (opened() === owner) {
        loading = false;
      }
    },
    failed(owner: DiscoveryOwner, error: unknown): void {
      if (opened() !== owner) {
        return;
      }
      const phase = loading ? "loading" : "setup";
      reset();
      options.onError(error, phase);
    },
  };
}
