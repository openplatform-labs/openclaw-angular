import { DestroyRef, inject, signal, untracked } from "@angular/core";
import {
  cancelStaleChunkRecovery,
  isStaleChunkImportError,
  retryStaleChunkReloadWhenReachable,
  scheduleStaleChunkReload,
} from "@ui/app/stale-chunk-reload.ts";

export type LazyPartState<T> =
  /** Not asked for, or closed by the person. */
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly value: T }
  | {
      readonly status: "error";
      readonly error: unknown;
      /** The gateway serves a newer build, which lacks this code. Offer a reload. */
      readonly stale: boolean;
      /** retry() waits for the gateway before it reloads the document. */
      readonly retrying: boolean;
    };

export type LazyPartOptions<T> = {
  load: () => Promise<T>;
  /** Reload without being asked when the code is gone, for parts the page cannot do without. */
  reloadsWhenStale?: boolean;
  /** Replaces the reload, for example to do the pending action again after it. */
  retryStale?: (canReload: () => boolean) => Promise<boolean>;
  onClose?: () => void;
  destroyRef?: DestroyRef;
};

/** A part of the shell whose code loads on request: the shell itself, a dialog, a dock, a card. */
export class LazyPart<T> {
  readonly #options: LazyPartOptions<T>;
  readonly #state = signal<LazyPartState<T>>({ status: "idle" });
  readonly state = this.#state.asReadonly();
  #attempt = 0;

  constructor(options: LazyPartOptions<T>) {
    this.#options = options;
    (options.destroyRef ?? inject(DestroyRef)).onDestroy(() => this.#leave());
  }

  /** Loads the part, again when it was closed before. Does nothing while it is open. */
  open(): void {
    if (untracked(this.#state).status === "idle") {
      void this.#load();
    }
  }

  async retry(): Promise<void> {
    const state = untracked(this.#state);
    if (state.status !== "error" || state.retrying) {
      return;
    }
    const current = this.#currentAttempt();
    if (state.stale) {
      this.#state.set({ ...state, retrying: true });
      const reload =
        this.#options.retryStale ??
        ((canReload: () => boolean) => retryStaleChunkReloadWhenReachable({ canReload }));
      if (await reload(current)) {
        return;
      }
    }
    if (current()) {
      await this.#load();
    }
  }

  close(): void {
    this.#leave();
    this.#state.set({ status: "idle" });
    this.#options.onClose?.();
  }

  async #load(): Promise<void> {
    this.#leave();
    const current = this.#currentAttempt();
    this.#state.set({ status: "loading" });
    try {
      const value = await this.#options.load();
      if (current()) {
        this.#state.set({ status: "ready", value });
      }
    } catch (error) {
      if (!current()) {
        return;
      }
      const stale = isStaleChunkImportError(error);
      this.#state.set({ status: "error", error, stale, retrying: false });
      if (stale && this.#options.reloadsWhenStale) {
        void scheduleStaleChunkReload({ canReload: current });
      }
    }
  }

  #currentAttempt(): () => boolean {
    const attempt = this.#attempt;
    return () => attempt === this.#attempt;
  }

  /** Ends the attempt, and the reload that waits for its error. */
  #leave(): void {
    this.#attempt += 1;
    const state = untracked(this.#state);
    if (state.status === "error" && state.stale) {
      cancelStaleChunkRecovery();
    }
  }
}
