import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { PanelScope } from "./panel-scope";

/** Gives the focus back to the control of the details that opened a review. */
export function createReviewReturn(scope: PanelScope) {
  const { core, host } = scope;
  let entry: { content: SidebarContent; source: HTMLButtonElement } | undefined;

  return {
    remember(content: SidebarContent, source: HTMLButtonElement): void {
      entry = { content, source };
    },
    /** The control, if the review is still what the detail panel shows. */
    take(): HTMLButtonElement | undefined {
      const current = entry;
      entry = undefined;
      return current?.content === host.sidebarContent ? current?.source : undefined;
    },
    restore(source: HTMLButtonElement | undefined, fallback?: () => void): void {
      if (!source) {
        return;
      }
      scope.afterRender(() => {
        const { activeElement, body } = source.ownerDocument;
        if (!core.alive() || entry || activeElement !== body) {
          return;
        }
        if (
          source.isConnected &&
          !source.disabled &&
          !source.closest("[inert]") &&
          source.checkVisibility()
        ) {
          source.focus({ preventScroll: true });
        } else {
          fallback?.();
        }
      });
    },
  };
}

export type ReviewReturn = ReturnType<typeof createReviewReturn>;
