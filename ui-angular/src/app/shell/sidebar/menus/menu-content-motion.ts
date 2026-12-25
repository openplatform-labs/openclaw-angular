import { DestroyRef, inject } from "@angular/core";
import { createLayoutMeasurement } from "../sessions/layout-measurement";

const HEIGHT_MS = 240;
const FADE_MS = 220;
const FADE_DELAY_MS = 80;

/**
 * Lets an open menu grow and shrink when some of its rows change, and fades the new rows in.
 * `surface` is undefined until the menu is on screen. Needs an injection context.
 */
export function animateMenuContent(options: {
  /** A new value when the rows may have changed. */
  readonly changed: () => unknown;
  readonly surface: () => HTMLElement | undefined;
  readonly rows: () => readonly Element[];
}): void {
  let previousText: string | undefined;
  let previousHeight = 0;
  let height: Animation | undefined;
  let fades: Animation[] = [];

  const stop = () => {
    height?.cancel();
    height = undefined;
    fades.forEach((fade) => fade.cancel());
    fades = [];
    options.surface()?.style.removeProperty("overflow");
  };
  createLayoutMeasurement(
    options.changed,
    () => {
      const surface = options.surface();
      if (!surface) {
        return undefined;
      }
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const rows = options.rows();
      const text = rows.map((row) => row.textContent).join("\n");
      if (previousText === undefined || previousText === text) {
        previousText = text;
        if (reduced) {
          stop();
        }
        if (!height) {
          previousHeight = surface.getBoundingClientRect().height;
        }
        return undefined;
      }
      const from = height ? surface.getBoundingClientRect().height : previousHeight;
      stop();
      const to = surface.getBoundingClientRect().height;
      previousText = text;
      previousHeight = to;
      if (reduced || surface.dataset["phase"] !== "open") {
        return undefined;
      }
      return () => {
        fades = rows.map((row) =>
          row.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: FADE_MS,
            delay: FADE_DELAY_MS,
            fill: "backwards",
          }),
        );
        if (Math.abs(to - from) < 1) {
          return;
        }
        surface.style.overflow = "hidden";
        height = surface.animate([{ height: `${from}px` }, { height: `${to}px` }], {
          duration: HEIGHT_MS,
          easing: "cubic-bezier(.2,.8,.2,1)",
        });
        height.onfinish = () => {
          height = undefined;
          surface.style.removeProperty("overflow");
        };
      };
    },
    { targets: () => [options.surface()], sync: true },
  );
  inject(DestroyRef).onDestroy(stop);
}
