import { signal } from "@angular/core";

export type PageCommands<Name extends string> = {
  /** The command that runs now, until it settles or the page moves on. */
  readonly running: () => Name | null;
  /** Starts at once. Rejects with the failure of a command that the page still shows. */
  run(this: void, name: Name, start: () => unknown): Promise<void>;
};

/**
 * Commands of a page, one shown at a time. A command that the page left goes on by itself: it is no
 * longer shown, and its failure is no longer reported here.
 */
export function createPageCommands<Name extends string>(
  presentationRetired: () => Promise<void>,
): PageCommands<Name> {
  const current = signal<{ name: Name } | null>(null);
  return {
    running: () => current()?.name ?? null,
    async run(name, start) {
      const retired = presentationRetired();
      const command = { name };
      const result = start();
      if (!(result instanceof Promise)) {
        return;
      }
      current.set(command);
      try {
        await Promise.race([result, retired]);
      } finally {
        current.update((shown) => (shown === command ? null : shown));
      }
    },
  };
}
