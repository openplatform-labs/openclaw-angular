import { DestroyRef, inject, assertInInjectionContext } from "@angular/core";

/** The surrounding injection context's DestroyRef, or undefined outside of one. */
export function currentDestroyRef(): DestroyRef | undefined {
  try {
    assertInInjectionContext(currentDestroyRef);
  } catch {
    return undefined;
  }
  return inject(DestroyRef);
}
