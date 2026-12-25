import { afterRenderEffect, type Signal, untracked } from "@angular/core";
import type { CommandPaletteMode } from "@ui/components/command-palette-contract.ts";
import { createResizeObserver } from "../../core/adapters/observers";

/** The palette grows or shrinks smoothly when the mode changes, and at once for anything else. */
export function createModeGlide(
  mode: Signal<CommandPaletteMode>,
  stack: Signal<HTMLElement>,
): void {
  let height: number | undefined;
  let shownMode: CommandPaletteMode | undefined;
  const measure = (next: CommandPaletteMode) => {
    const element = stack();
    const from = height;
    height = element.getBoundingClientRect().height;
    const switched = shownMode !== undefined && next !== shownMode;
    shownMode = next;
    if (
      switched &&
      from !== undefined &&
      Math.abs(from - height) > 1 &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      element.animate([{ height: `${from}px` }, { height: `${height}px` }], {
        duration: 180,
        easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
      });
    }
  };
  afterRenderEffect({
    read: () => {
      const next = mode();
      untracked(() => measure(next));
    },
  });
  createResizeObserver(
    () => [stack()],
    () => untracked(() => measure(mode())),
  );
}
