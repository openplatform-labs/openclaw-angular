import { DestroyRef, inject, Injectable, signal, untracked } from "@angular/core";
import type { MountedApplicationShell } from "@ui/app/context-types.ts";
import type { MentionsCapability } from "@ui/app/mentions.ts";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../core/runtime/application-context.token";

/**
 * What the shell tells `window.openclawControlUi`, which automation reads. The values are read
 * again whenever a signal behind them changes, so give getters that read signals.
 */
export type ShellReadiness = {
  readonly activeSessionKey: string;
  /** `settled` of the route outlet. */
  readonly pageSettled: boolean;
  /** The navigation is on screen: not collapsed, and its drawer not closed. */
  readonly navigationVisible: boolean;
  /** Resolves once the visible navigation shows its rows; false while its code loads. */
  navigationRendered?(): Promise<boolean>;
  /** The terminal of the shell accepts a request to open. */
  readonly terminalActivationReady: boolean;
};

export type MountedShell = MountedApplicationShell & {
  readonly readiness?: ShellReadiness;
};

/** Where the shell reports itself to the application while it is on screen. */
@Injectable({ providedIn: "root" })
export class ShellRegistration {
  readonly #owner = inject(APPLICATION_CONTEXT_OWNER);
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #mounted = signal<MountedShell | null>(null);
  #attention: Promise<MentionsCapability | null> | undefined;

  readonly mounted = this.#mounted.asReadonly();

  /** Ends with `destroyRef`, unless another shell took over before. */
  mount(shell: MountedShell, destroyRef = inject(DestroyRef)): void {
    this.#owner.setShell(shell);
    untracked(() => this.#mounted.set(shell));
    destroyRef.onDestroy(() => {
      if (untracked(this.#mounted) === shell) {
        this.#owner.setShell(null);
        this.#mounted.set(null);
      }
    });
  }

  /**
   * Loads and starts what fills the inbox of the sidebar: failed automations, sign-ins that need
   * a renewal, updates and mentions. Nothing of it loads before something shows the inbox.
   * Resolves to null when the application ended before. A failed load may be tried again.
   */
  activateAttention(): Promise<MentionsCapability | null> {
    const { lifecycleAbortSignal, sidebarAttention } = this.#context;
    this.#attention ??= import("@ui/components/sidebar-attention-store.ts").then(
      ({ SidebarAttentionStoreOwner }) =>
        lifecycleAbortSignal?.aborted
          ? null
          : sidebarAttention.activate(SidebarAttentionStoreOwner),
    );
    this.#attention.catch(() => {
      this.#attention = undefined;
    });
    return this.#attention;
  }
}
