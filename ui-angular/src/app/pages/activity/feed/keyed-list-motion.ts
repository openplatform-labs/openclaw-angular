import { computed, DestroyRef, inject, untracked } from "@angular/core";
import { createLayoutMeasurement } from "../../../shell/sidebar/sessions/layout-measurement";
import { createMediaQuery } from "../../../shared/content/platform";

type Row = { readonly id: string; readonly element: HTMLElement };

const timing = { duration: 150, easing: "cubic-bezier(0.19, 1, 0.22, 1)", delay: 0 };
const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, index) => id === b[index]);

/**
 * Rows glide to their new places, new ones fade in and the list grows or shrinks with them, when
 * the order changes while nobody reads. Replaces ui/src/lib/reactive/keyed-list-motion.ts for a
 * list that is always there; `rows` are its elements in the order of the page.
 */
export function createKeyedListMotion(input: {
  ids: () => readonly string[];
  rows: () => readonly Row[];
  shell: () => HTMLElement | undefined;
  content: () => HTMLElement | undefined;
  /** Another list has a place of its own: nothing moves between the two. */
  scope: () => unknown;
  active: () => boolean;
  ready: () => boolean;
}): void {
  const ids = computed(input.ids, { equal: sameIds });
  const reduced = createMediaQuery("(prefers-reduced-motion: reduce)");
  const positions = new Map<string, number>();
  const animations = new Map<string, Animation>();
  let heightAnimation: Animation | undefined;
  let previous: { ids: readonly string[]; scope: unknown; active: boolean } | undefined;
  let height = 0;
  let destroyed = false;

  const cancel = () => {
    heightAnimation?.cancel();
    heightAnimation = undefined;
    for (const animation of animations.values()) {
      animation.cancel();
    }
    animations.clear();
    const shell = untracked(input.shell);
    if (shell) {
      shell.style.overflow = "";
    }
  };

  createLayoutMeasurement(
    () => ({
      ids: ids(),
      rows: input.rows(),
      scope: input.scope(),
      active: input.active(),
      ready: input.ready(),
      reduced: reduced(),
    }),
    (next) => {
      const shell = input.shell();
      const content = input.content();
      if (
        !shell?.isConnected ||
        !content ||
        !sameIds(
          next.ids,
          next.rows.map((row) => row.id),
        )
      ) {
        return undefined;
      }
      const reset =
        previous !== undefined &&
        (next.scope !== previous.scope || next.active !== previous.active);
      const changed = !sameIds(next.ids, previous?.ids ?? []);
      const resting = !changed && !reset && !next.reduced;
      if (resting && (heightAnimation || animations.size > 0)) {
        return undefined;
      }
      const origin = shell.getBoundingClientRect().top;
      const fromHeight = heightAnimation ? shell.getBoundingClientRect().height : height;
      const toHeight = content.getBoundingClientRect().height;
      const rows = next.rows.map(({ id, element }) => {
        const style = getComputedStyle(element);
        const translate =
          animations.has(id) && style.transform !== "none"
            ? new DOMMatrixReadOnly(style.transform).m42
            : 0;
        const top = element.getBoundingClientRect().top - origin - translate;
        const before = positions.get(id);
        return {
          id,
          element,
          top,
          delta: before === undefined ? 0 : before + translate - top,
          opacity: before === undefined ? 0 : Number(style.opacity),
        };
      });
      return () => {
        if (destroyed) {
          return;
        }
        height = toHeight;
        positions.clear();
        for (const row of rows) {
          positions.set(row.id, row.top);
        }
        if (resting) {
          return;
        }
        const animate =
          previous !== undefined && next.ready && next.active && !next.reduced && !reset && changed;
        cancel();
        previous = next.ready ? next : undefined;
        if (!animate) {
          return;
        }
        for (const { id, element, delta, opacity } of rows) {
          if (delta === 0 && opacity === 1) {
            continue;
          }
          const animation = element.animate(
            [
              { transform: `translateY(${delta}px)`, opacity },
              { transform: "translateY(0px)", opacity: 1 },
            ],
            timing,
          );
          animations.set(id, animation);
          animation.onfinish = () => {
            if (animations.get(id) === animation) {
              animation.cancel();
              animations.delete(id);
            }
          };
        }
        if (fromHeight === toHeight) {
          return;
        }
        shell.style.overflow = "clip";
        const animation = shell.animate(
          [{ height: `${fromHeight}px` }, { height: `${toHeight}px` }],
          { ...timing, fill: "both" },
        );
        heightAnimation = animation;
        animation.onfinish = () => {
          if (heightAnimation === animation) {
            animation.cancel();
            heightAnimation = undefined;
            shell.style.overflow = "";
          }
        };
      };
    },
    { targets: () => [input.content()] },
  );
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    cancel();
  });
}
