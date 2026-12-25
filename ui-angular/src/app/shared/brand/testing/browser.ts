import { installPopoverPolyfill } from "@ui/test-helpers/popover.ts";
import { installSafeLocalStorageForTesting } from "@ui/test-helpers/storage.ts";

/** Test support only. What the brand components need and jsdom does not have. */
export function prepareJsdomForBrand(): void {
  installPopoverPolyfill();
  installSafeLocalStorageForTesting(window);
  globalThis.matchMedia ??= (media) =>
    Object.assign(new EventTarget(), {
      media,
      matches: false,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
    });
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  Element.prototype.getAnimations ??= () => [];
}
