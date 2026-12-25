import {
  afterNextRender,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  EnvironmentInjector,
  inject,
} from "@angular/core";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";

/**
 * Keeps the focus in a list when the row of this component is removed: it goes to the same control
 * of the next row, then of the one before. When the row stays, it goes back to where it was, which
 * a button that is off meanwhile loses. `controls` selects one control in each row, and what takes
 * the focus when no row is left.
 *
 *     private readonly keepFocus = removedRowFocus(".secrets-store__menu > button");
 *     await this.keepFocus(() => this.store.remove(entry));
 */
export function removedRowFocus(
  controls: string,
): (removal: () => Promise<unknown>) => Promise<void> {
  const document = inject(DOCUMENT);
  const row = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const destroyRef = inject(DestroyRef);
  /** This component is gone when the row is. */
  const injector = inject(EnvironmentInjector);

  const isNowhere = () => {
    const { activeElement, body } = document;
    return !activeElement || activeElement === body;
  };

  return async (removal) => {
    const before = document.activeElement;
    const all = [...document.querySelectorAll<HTMLElement>(controls)];
    const own = all.findIndex((control) => row.contains(control));
    const others = [...all.slice(own + 1), ...all.slice(0, Math.max(own, 0)).toReversed()];
    const same = [before, all[own]].filter((control) => control instanceof HTMLElement);
    await removal();
    const moveFocus = async () => {
      if (!isNowhere()) return;
      // A Carbon button is on again only after it has rendered itself.
      await (before && Reflect.get(before, "updateComplete"));
      const target = (destroyRef.destroyed ? others : same).find(isUsable);
      if (target && isNowhere()) focusProgrammatically(target);
    };
    afterNextRender(() => void moveFocus(), { injector });
  };
}

function isUsable(control: HTMLElement): boolean {
  return (
    control.isConnected &&
    !control.matches(":disabled, [disabled]") &&
    // What was in a menu is hidden by now. jsdom does not know.
    control.checkVisibility?.() !== false
  );
}
