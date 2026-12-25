import { signal, untracked } from "@angular/core";
import {
  toastOwnerFor,
  type ToastEntry,
  type ToastOptions,
  type ToastPlacement,
} from "@ui/lib/toast.ts";

export const TOAST_HOST_TAG = "openclaw-toast-host";

/**
 * The element the toast owner in ui/src drives. The owner moves it between the shell, the
 * navigation drawer and an open modal, so its state follows DOM connection, not component life.
 */
export class ToastHostElement extends HTMLElement {
  readonly #toasts = signal<readonly ToastEntry[]>([]);
  readonly #open = signal<readonly ToastPlacement[]>([]);
  readonly entries = this.#toasts.asReadonly();
  readonly openLanes = this.#open.asReadonly();
  /** Resolves once the current entries are rendered. ToastService supplies it. */
  whenRendered: () => Promise<boolean> = () => Promise.resolve(true);

  get toasts(): readonly ToastEntry[] {
    return untracked(this.#toasts);
  }

  set toasts(toasts: readonly ToastEntry[]) {
    untracked(() => this.#toasts.set(toasts));
    toastOwnerFor(this).afterPropertyChange();
  }

  get open(): readonly ToastPlacement[] {
    return untracked(this.#open);
  }

  set open(open: readonly ToastPlacement[]) {
    untracked(() => this.#open.set(open));
    toastOwnerFor(this).afterPropertyChange();
  }

  get updateComplete(): Promise<boolean> {
    return this.whenRendered();
  }

  show(options: ToastOptions): void {
    untracked(() => toastOwnerFor(this).show(options));
  }

  connectedCallback(): void {
    untracked(() => toastOwnerFor(this).connect());
  }

  disconnectedCallback(): void {
    untracked(() => toastOwnerFor(this).disconnect());
  }
}

if (!customElements.get(TOAST_HOST_TAG)) {
  customElements.define(TOAST_HOST_TAG, ToastHostElement);
}
