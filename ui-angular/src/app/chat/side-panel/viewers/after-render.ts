import { afterNextRender, DestroyRef, type Injector, untracked } from "@angular/core";

/** Resolves once the current state is on screen, or when the owner is destroyed. */
export function afterRender(injector: Injector): Promise<void> {
  return new Promise((resolve) => {
    const destroyRef = injector.get(DestroyRef);
    if (destroyRef.destroyed) {
      resolve();
      return;
    }
    const release = destroyRef.onDestroy(() => resolve());
    untracked(() =>
      afterNextRender(
        () => {
          release();
          resolve();
        },
        { injector },
      ),
    );
  });
}
