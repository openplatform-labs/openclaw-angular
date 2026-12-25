import { computed, signal } from "@angular/core";

/** Pending while a write runs. A page that was left does not wait for its writes. */
export function createPageWrites(presentationRetired: () => Promise<void>) {
  const writes = signal<readonly { retired: Promise<void> }[]>([]);
  return {
    pending: computed(() => {
      const current = presentationRetired();
      return writes().some(({ retired }) => retired === current);
    }),
    async track(completion: Promise<unknown>): Promise<void> {
      const write = { retired: presentationRetired() };
      writes.update((current) => [...current, write]);
      try {
        await Promise.race([completion, write.retired]);
      } finally {
        writes.update((current) => current.filter((candidate) => candidate !== write));
      }
    },
  };
}
