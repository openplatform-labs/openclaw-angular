import { afterRenderEffect, untracked, type Signal } from "@angular/core";
import type { Menu } from "../../floating/menu";
import type { OverlayFocusIntent } from "../../floating/overlay-controller";

export type MenuPoint = { readonly x: number; readonly y: number };

/** An open menu in a state. Another `anchor` object is a newly opened menu. */
export type AnchoredMenu = {
  readonly anchor: MenuPoint;
  /** Gets the focus back when the menu closes. */
  readonly trigger: HTMLElement | null;
  /** By default the first row. */
  readonly focus?: OverlayFocusIntent;
};

/**
 * Shows `menu` at the point that a state says and hides it when that says nothing. `refused` runs
 * when the menu cannot open, so that the state does not go on saying that it is open. Needs an
 * injection context.
 */
export function openAtAnchor(
  menu: Signal<Menu>,
  read: () => AnchoredMenu | null,
  refused: () => void,
): void {
  let shown: MenuPoint | undefined;
  // After rendering: the menu reads its label and entries as it opens.
  afterRenderEffect(() => {
    const open = read();
    const view = menu();
    untracked(() => {
      if (open?.anchor === shown) {
        return;
      }
      shown = open?.anchor;
      if (!open) {
        view.close(view.overlay.containsFocus() ? "return" : "none");
        return;
      }
      const { anchor, trigger, focus = "first" } = open;
      if (!view.openAt(anchor, trigger ? { returnTarget: trigger, focus } : { focus })) {
        refused();
      }
    });
  });
}
