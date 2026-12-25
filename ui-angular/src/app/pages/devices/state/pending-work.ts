import { computed, signal } from "@angular/core";

/** Counts submitted work for "saving" states. Retired work no longer counts or reports. */
export class PendingWork {
  readonly #count = signal(0);
  #lifetime = Promise.withResolvers<void>();

  readonly active = computed(() => this.#count() > 0);

  retire(): void {
    this.#lifetime.resolve();
    this.#lifetime = Promise.withResolvers<void>();
    this.#count.set(0);
  }

  /** `onError` runs only when the work was not retired. */
  async track(work: Promise<unknown>, onError: (error: unknown) => void): Promise<void> {
    const lifetime = this.#lifetime;
    this.#count.update((count) => count + 1);
    try {
      await Promise.race([work, lifetime.promise]);
    } catch (error) {
      if (this.#lifetime === lifetime) {
        onError(error);
      }
    } finally {
      if (this.#lifetime === lifetime) {
        this.#count.update((count) => count - 1);
      }
    }
  }
}
