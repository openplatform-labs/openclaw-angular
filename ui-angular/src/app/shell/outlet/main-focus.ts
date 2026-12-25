import { activeElement } from "@ui/components/focus-navigation.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";

/**
 * Moves focus to the main region if the page that had it is gone. Focus that a person or the new
 * page put elsewhere stays, for example on the link in the sidebar that was just used.
 */
export function focusMainRegion(main: HTMLElement | null | undefined): boolean {
  if (!main?.isConnected) {
    return false;
  }
  const { body, documentElement } = main.ownerDocument;
  const active = activeElement(body);
  const held =
    active && active !== body && active !== documentElement && !active.closest("[inert]");
  if (held) {
    return false;
  }
  focusProgrammatically(main, { preventScroll: true });
  return true;
}
