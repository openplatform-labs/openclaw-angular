import { effect, untracked } from "@angular/core";
import { isDesktopPanelAvailable } from "@ui/app/panel-availability.ts";
import { loadSettings } from "@ui/app/settings.ts";
import { canonicalUiSessionKeyForPersistence } from "@ui/lib/sessions/session-key.ts";
import { migrateLegacyDockVisibility } from "@ui/pages/chat/sidebar-layout-legacy-migration.ts";
import { normalizeSidebarLayout } from "@ui/pages/chat/sidebar-layout-normalize.ts";
import type { PanelLayout } from "./panel-layout";
import type { PanelScope } from "./panel-scope";

/**
 * Reads the stored layout of the session again when another connection may know the session by
 * another name, and when it was renamed. Without a stored layout a renamed session keeps its
 * panels, and another gateway starts without any. Source: applyGatewaySnapshot in
 * chat-pane-context.ts:500-521.
 */
export function followLayoutSource(
  { host, gateway }: PanelScope,
  layout: Pick<PanelLayout, "restore">,
  ports: { beforeRestore: () => void; restored: () => void },
): void {
  const persistenceKey = () => canonicalUiSessionKeyForPersistence(host, host.sessionKey);
  const readStored = (sessionKey: string) => {
    const stored = migrateLegacyDockVisibility({
      settings: loadSettings(),
      sessionKey,
      browserAvailable: host.browserPanelAvailable === true,
      desktopAvailable: isDesktopPanelAvailable(gateway()),
    }).sidebarSessionLayouts?.[sessionKey];
    return stored && layout.restore(normalizeSidebarLayout(stored));
  };
  const read = () => {
    const { client, connected, hello, sessionKey } = host;
    return { client, connected, hello, sessionKey };
  };

  let last = untracked(read);
  let key = untracked(persistenceKey);
  let source = { client: last.client, ready: last.connected };
  untracked(() => {
    host.sidebarLayout = (key && readStored(key)) || layout.restore(host.sidebarLayout);
  });

  effect(() => {
    const next = read();
    // The agents can change the name too, but then the layout on screen is the one to keep.
    void host.agentsList;
    untracked(() => {
      const previousKey = key;
      key = persistenceKey();
      const sameSource =
        next.client === last.client &&
        next.connected === last.connected &&
        next.hello === last.hello &&
        next.sessionKey === last.sessionKey;
      last = next;
      const clientChanged = next.client !== null && next.client !== source.client;
      const sourceChanged = clientChanged || (next.connected && !source.ready);
      if (sameSource || !key || (!sourceChanged && key === previousKey)) {
        return;
      }
      source = { client: next.client, ready: next.connected };
      ports.beforeRestore();
      const stored = readStored(key);
      if (stored) {
        host.sidebarLayout = stored;
      } else if (clientChanged) {
        host.sidebarLayout = { columns: [] };
      } else if (key !== previousKey && host.sidebarLayout.columns.length > 0) {
        host.updateSidebarLayout(host.sidebarLayout);
      }
      ports.restored();
    });
  });
}
