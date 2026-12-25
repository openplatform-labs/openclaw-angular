import { afterNextRender, computed, DestroyRef, inject, Injector, signal } from "@angular/core";
import type { ModelSetupConnection } from "@ui/pages/model-setup/first-run-setup.ts";

type Connection = ModelSetupConnection | null;

/**
 * Whether the wizard waits for a change to be saved. It says so one render after the change
 * started, so that an answer that is there at once does not flicker, and only for the connection
 * that the change belongs to. `getConnection` has to track what it reads.
 */
export function createModelSetupSaving(getConnection: () => Connection) {
  const injector = inject(Injector);
  const destroyRef = inject(DestroyRef);
  const presented = signal<{ owner: Connection } | null>(null);
  let lifetime = Promise.withResolvers<void>();

  const rendered = () =>
    new Promise<void>((resolve) => {
      if (destroyRef.destroyed) {
        resolve();
      } else {
        afterNextRender({ read: () => resolve() }, { injector });
      }
    });

  return {
    saving: computed(() => {
      const current = presented();
      return current !== null && current.owner === getConnection();
    }),
    retire(): void {
      lifetime.resolve();
      lifetime = Promise.withResolvers<void>();
    },
    /** Ends with `pending` or when it is retired. The caller handles a failure of `pending`. */
    async present(pending: Promise<unknown>, isCurrent: () => boolean): Promise<void> {
      const owner = getConnection();
      const finished = Promise.race([
        lifetime.promise,
        pending.then(
          () => undefined,
          () => undefined,
        ),
      ]);
      await Promise.race([finished, rendered()]);
      const presentation = { owner };
      if (isCurrent() && owner === getConnection()) {
        presented.set(presentation);
      }
      await finished;
      presented.update((current) => (current === presentation ? null : current));
    },
  };
}
