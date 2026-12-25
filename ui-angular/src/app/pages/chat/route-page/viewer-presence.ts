import type { DestroyRef } from "@angular/core";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { sessionViewerPresenceForGateway } from "@ui/lib/session-viewer-presence.ts";
import type { ChatSplitLayout } from "@ui/pages/chat/split-layout-types.ts";
import { visiblePanesOf } from "@ui/pages/chat/split-layout.ts";

/** Tells the Gateway which sessions of this page are on screen. */
export function createChatViewerPresence(destroyRef: DestroyRef) {
  const owner = {};
  let current: ApplicationGateway | undefined;
  const clear = () => {
    if (current) {
      sessionViewerPresenceForGateway(current).unwatch(owner);
      current = undefined;
    }
  };
  destroyRef.onDestroy(clear);

  return {
    clear,
    sync(
      gateway: ApplicationGateway,
      layout: ChatSplitLayout,
      narrow: boolean,
      unwatchedPaneIds: ReadonlySet<string>,
    ): void {
      if (current !== gateway) {
        clear();
        current = gateway;
      }
      sessionViewerPresenceForGateway(gateway).watch(
        owner,
        visiblePanesOf(layout, narrow)
          .filter((pane) => !unwatchedPaneIds.has(pane.id))
          .map((pane) => pane.sessionKey),
      );
    },
  };
}
