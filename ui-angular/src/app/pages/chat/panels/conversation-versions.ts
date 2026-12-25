import { untracked } from "@angular/core";
import { loadChatBranches } from "@ui/pages/chat/chat-history-branches.ts";
import type { PanelScope } from "./panel-scope";

/** Reads the versions of a conversation while a list of them is open. */
export function createConversationVersions(scope: PanelScope, mobileListOpen: () => boolean) {
  let menu: { conversation: string; close: (() => void) | undefined } | undefined;

  const retire = () => {
    const close = menu?.close;
    // Closing the menu reports its visibility again, so it must no longer be registered here.
    menu = undefined;
    close?.();
  };
  const renew = () =>
    untracked(() => {
      if (menu && menu.conversation !== scope.conversation()) {
        retire();
      }
      if (scope.core.alive() && scope.core.presented() && (menu || mobileListOpen())) {
        void loadChatBranches(scope.host);
      }
    });

  return {
    onMenuOpenChange(open: boolean, close?: () => void): void {
      menu = open ? { conversation: untracked(scope.conversation), close } : undefined;
      if (open) {
        renew();
      }
    },
    retire,
    renew,
  };
}

export type ConversationVersions = ReturnType<typeof createConversationVersions>;
