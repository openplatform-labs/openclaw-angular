import { afterRenderEffect } from "@angular/core";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";

export type ScrollRestore = {
  /** The position is only set again when one of these values changes. */
  readonly identity: readonly unknown[];
  readonly target: HTMLElement | null | undefined;
  readonly top?: number;
  readonly left?: "end";
};

/** Scrolls to a saved position after the content is on screen. */
export function createScrollRestore(
  read: () => ScrollRestore | null,
  options?: AdapterOptions,
): void {
  const injector = adapterInjector(createScrollRestore, options);
  let previous: readonly unknown[] | null = null;
  afterRenderEffect(
    {
      write: () => {
        const next = read();
        if (!next) {
          previous = null;
          return;
        }
        if (previous !== null && sameScope(previous, next.identity)) {
          return;
        }
        previous = next.identity;
        if (next.target) {
          if (next.top !== undefined) {
            next.target.scrollTop = next.top;
          }
          if (next.left === "end") {
            next.target.scrollLeft = next.target.scrollWidth;
          }
        }
      },
    },
    { injector },
  );
}
