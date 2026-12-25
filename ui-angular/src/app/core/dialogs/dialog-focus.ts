import { activeElement } from "@ui/components/focus-navigation.ts";
import { containsComposed } from "@ui/components/overlay-registry.ts";
import { composedParent } from "@ui/lib/navigation-click.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";

export type DialogReturnFocus = {
  returnFocus: HTMLElement | null;
  returnFocusOverride: HTMLElement | null | undefined;
};

/**
 * Returns focus after a dialog closed. Leaves focus alone when the user or the app already
 * moved it outside `surface`, the closed dialog's element.
 */
export function restoreDialogFocus(dialog: DialogReturnFocus, surface: HTMLElement): void {
  const { returnFocus: original, returnFocusOverride: override } = dialog;
  const target = override === undefined ? original : override;
  const doc = surface.ownerDocument;
  const focused = () => activeElement(doc.body);
  const active = focused();
  if (override === null && active === original) {
    original?.blur();
  }
  const mayRestore =
    !active ||
    active === doc.body ||
    active === doc.documentElement ||
    active === original ||
    containsComposed(surface, active);
  if (!target?.isConnected || !mayRestore) {
    return;
  }
  if (isFocusable(target)) {
    focusTarget(target);
    return;
  }
  // The trigger may be inert or disabled until the action that closed the dialog settles.
  queueMicrotask(() => {
    if (target.isConnected && focused() === active && isFocusable(target)) {
      focusTarget(target);
    }
  });
}

function focusTarget(target: HTMLElement): void {
  focusProgrammatically(target, { preventScroll: true });
  target.dispatchEvent(new Event("openclaw:restore-focus"));
}

function isFocusable(target: HTMLElement): boolean {
  if (target.matches(":disabled")) {
    return false;
  }
  for (let element: Element | null = target; element; element = composedParent(element)) {
    if (element.hasAttribute("inert")) {
      return false;
    }
  }
  return true;
}
