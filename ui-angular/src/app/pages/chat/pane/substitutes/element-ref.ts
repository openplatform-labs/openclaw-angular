import { DestroyRef, inject } from "@angular/core";

/** Replaces ui/src/lib/reactive/element-ref.ts, whose cleanup belongs to a Solid owner. */
export function connectedElementRef<T extends Element>() {
  let current: T | undefined;
  return {
    read: () => (current?.isConnected ? current : null),
    bind: (element: T) => {
      current = element;
      return () => {
        if (current === element) {
          current = undefined;
        }
      };
    },
  };
}

/** Call it in an injection context: destroying that releases the element. */
export function elementRef<T extends Element>(
  register: ((element: T) => void | (() => void)) | undefined,
): (element: T) => void {
  let release: void | (() => void);
  inject(DestroyRef).onDestroy(() => release?.());
  return (element) => {
    release?.();
    release = register?.(element);
  };
}
