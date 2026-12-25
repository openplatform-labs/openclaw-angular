import {
  afterNextRender,
  ApplicationRef,
  DestroyRef,
  type Injector,
  untracked,
} from "@angular/core";

/** Runs callbacks once the current state is on screen. After the owner is destroyed it does not. */
export function createAfterRender(injector: Injector): (callback: () => void) => void {
  // When the application ends, its injector goes before the views, which still clean up.
  const owners = [injector, injector.get(ApplicationRef).injector].map((owner) =>
    owner.get(DestroyRef),
  );
  return (callback) => {
    if (!owners.some((owner) => owner.destroyed)) {
      untracked(() => afterNextRender({ mixedReadWrite: callback }, { injector }));
    }
  };
}
