import { DestroyRef, inject } from "@angular/core";
import { createMediaQuerySource } from "../../../shared/content/platform";

export interface EffortMotionElements {
  /** The name of the level. */
  readonly value: () => HTMLElement | undefined;
  readonly sweep: () => HTMLElement | undefined;
  readonly glow: () => HTMLElement | undefined;
}

export interface EffortMotion {
  /** The level changes. While the pointer drags, its name does not slide. */
  change(from: EffortStep, to: EffortStep, dragging: boolean): void;
  /** The highest level is left without a choice. */
  fadeUltra(): void;
  stopValue(): void;
  cancel(): void;
}

export type EffortStep = { readonly index: number; readonly ultra: boolean };

const halo = (blur: number) => `0 0 ${blur}px var(--reasoning-glow-color)`;
const SWEEP: Keyframe[] = [
  { transform: "translateX(-100%)", easing: "cubic-bezier(.3, 0, .6, .6)" },
  { transform: "translateX(-50%)", offset: 0.16 },
  { transform: "translateX(20%)", offset: 1 / 3 },
  { transform: "translateX(70%)", offset: 7 / 15 },
  { transform: "translateX(120%)", offset: 2 / 3 },
  { transform: "translateX(200%)", offset: 13 / 15, easing: "ease-out" },
  { transform: "translateX(210%)" },
];
const GLOW: Keyframe[] = [
  { boxShadow: halo(0), opacity: 0, easing: "ease-out" },
  { boxShadow: halo(18), opacity: 1, offset: 0.3, easing: "ease-out" },
  { boxShadow: halo(0), opacity: 0 },
];

function fade(element: HTMLElement | undefined, animation: Animation | undefined) {
  if (!element || !animation || animation.playState === "finished") {
    return undefined;
  }
  const { opacity, transform, boxShadow } = getComputedStyle(element);
  animation.cancel();
  return element.animate(
    [
      { opacity, transform, boxShadow },
      { opacity: 0, transform, boxShadow },
    ],
    { duration: 120, easing: "ease-out" },
  );
}

/**
 * The animations of the effort slider. None with reduced motion.
 *
 * Port of the animations in ui/src/pages/chat/components/chat-effort-picker-panel.tsx. Call it in
 * an injection context.
 */
export function createEffortMotion(elements: EffortMotionElements): EffortMotion {
  const reduced = createMediaQuerySource("(prefers-reduced-motion: reduce)");
  let value: Animation | undefined;
  let sweep: Animation | undefined;
  let glow: Animation | undefined;

  const cancel = () => {
    value?.cancel();
    sweep?.cancel();
    glow?.cancel();
    value = sweep = glow = undefined;
  };
  reduced.subscribe((reduce) => reduce && cancel());
  inject(DestroyRef).onDestroy(cancel);

  const fadeUltra = () => {
    sweep = fade(elements.sweep(), sweep);
    glow = fade(elements.glow(), glow);
  };
  return {
    change(from, to, dragging) {
      if (reduced.read()) {
        cancel();
        return;
      }
      if (from.index === to.index) {
        return;
      }
      if (from.ultra && !to.ultra) {
        fadeUltra();
      }
      if (!dragging) {
        value?.cancel();
        value = elements.value()?.animate(
          [
            { transform: `translateY(${to.index > from.index ? 6 : -6}px)`, opacity: 0 },
            { transform: "translateY(0)", opacity: 1 },
          ],
          { duration: 160, easing: "ease-out" },
        );
      }
      if (to.ultra && !from.ultra) {
        sweep?.cancel();
        glow?.cancel();
        sweep = elements.sweep()?.animate(SWEEP, { duration: 750 });
        glow = elements.glow()?.animate(GLOW, { duration: 900 });
      }
    },
    fadeUltra,
    stopValue: () => value?.cancel(),
    cancel,
  };
}
