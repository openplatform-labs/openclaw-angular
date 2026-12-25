import { afterRenderEffect, inject, DestroyRef, untracked } from "@angular/core";
import type { PanelTabFocus } from "../../../shared/panel/tab-strip";
import type { RegionContext } from "./region-context";

const focused = () =>
  document.activeElement instanceof HTMLElement ? document.activeElement : null;

/**
 * When a narrow pane covers the conversation with a panel, the focus goes to the tab of that panel,
 * and back to where it was when the conversation returns. A move by the reader in the meantime
 * wins. Source: scheduleFocusTransition.
 */
export function createRegionFocusLock(context: RegionContext, tabFocus: PanelTabFocus): void {
  let previous: boolean | undefined;
  let before: HTMLElement | null = null;
  let frame = 0;

  const lock = () => {
    const { shell, outlet } = context.elements;
    const active = focused();
    const given = context.sideFocusOrigin()?.() ?? null;
    const origin =
      active && shell.contains(active) && !outlet?.contains(active) ? active : given;
    if (!origin) {
      return;
    }
    before = origin;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const now = focused();
      const moved = now && now !== document.body && now !== origin;
      if (context.sideFocusLocked() && !moved) {
        tabFocus.focusActive();
      }
    });
  };

  const unlock = () => {
    const { header, outlet } = context.elements;
    const target = before;
    before = null;
    const active = focused();
    const adrift = !active || active === document.body;
    const inSide = active !== null && outlet?.contains(active) === true;
    if (!target || !(adrift || (inSide && context.layout().open !== true))) {
      return;
    }
    target.focus({ preventScroll: true });
    if (document.activeElement !== target) {
      header.focus({ preventScroll: true });
    }
  };

  afterRenderEffect(() => {
    const locked = context.sideFocusLocked();
    if (locked !== previous) {
      previous = locked;
      untracked(locked ? lock : unlock);
    }
  });
  inject(DestroyRef).onDestroy(() => cancelAnimationFrame(frame));
}
