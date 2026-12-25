import { computed, Injectable, signal } from "@angular/core";

export type SecretReveal = {
  title: string;
  message: string;
  /** Shown once. Closing needs the acknowledgement button while it is present. */
  secret?: string;
  acknowledgeLabel: string;
  dismissHint?: string;
  callout?: string;
  note?: string;
};

type Entry = { reveal: SecretReveal; settle: () => void };

/**
 * Secrets the gateway hands out a single time. Lives in the root injector because one can arrive
 * after its page was left. A secret stays in memory only until it is acknowledged.
 */
@Injectable({ providedIn: "root" })
export class SecretRevealService {
  readonly #entries = signal<readonly Entry[]>([]);
  readonly #dismissRefused = signal(false);

  /** The dialog to render, oldest first. */
  readonly current = computed(() => this.#entries()[0]?.reveal ?? null);
  /** A dismissal was refused: show `dismissHint`. */
  readonly dismissRefused = this.#dismissRefused.asReadonly();

  /** Resolves when the person closed the dialog. */
  show(reveal: SecretReveal): Promise<void> {
    return new Promise((settle) => {
      this.#entries.update((entries) => [...entries, { reveal, settle }]);
    });
  }

  acknowledge(): void {
    const [entry] = this.#entries();
    if (entry) {
      this.#entries.update((entries) => entries.slice(1));
      this.#dismissRefused.set(false);
      entry.settle();
    }
  }

  /** Escape, backdrop or close button. Returns false while a secret would be lost. */
  dismiss(): boolean {
    if (this.current()?.secret) {
      this.#dismissRefused.set(true);
      return false;
    }
    this.acknowledge();
    return true;
  }
}
