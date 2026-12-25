import { computed, untracked, type Signal } from "@angular/core";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import type { SessionsPageStore } from "../../../pages/sessions/state/sessions-page.store";
import type { SessionMenuProps } from "../menu/session-menu.types";

/** The open row menu of the sessions page, for createSessionMenu. Null while it is closed. */
export function sessionsPageMenuProps(
  store: Pick<SessionsPageStore, "menu" | "closeMenu" | "runMenuAction">,
): Signal<SessionMenuProps | null> {
  return computed(() => {
    const open = store.menu();
    if (!open) {
      return null;
    }
    const { menu, row: _row, ...state } = open;
    return {
      ...state,
      anchor: menu,
      compact: isMobileNavLayout(),
      involvingMeContext: false,
      nestedSession: null,
      selectionCount: 1,
      snoozeAllowed: false,
      // An action follows its close at once, and the store runs it for the row of the open menu.
      onClose: () =>
        queueMicrotask(() => {
          if (untracked(store.menu)?.menu === menu) {
            store.closeMenu();
          }
        }),
      onAction: (action) => {
        // This page does not offer to snooze.
        if (action.kind !== "snooze" && action.kind !== "wake") {
          store.runMenuAction(action);
        }
      },
    };
  });
}
