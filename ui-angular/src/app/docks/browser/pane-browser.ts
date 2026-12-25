import { DestroyRef, inject, type Provider } from "@angular/core";
import { resolveControlUiAuthToken } from "@ui/app/control-ui-auth.ts";
import { isBrowserPanelAvailable } from "@ui/app/panel-availability.ts";
import { resolveChatLinkFaviconFetcher } from "@ui/pages/chat/link-favicon-loader.ts";
import { lazyPaneView } from "../../chat/side-panel/region/sidebar-panel";
import { registerChatBrowserPanelView } from "../../pages/chat/composer-state/substitutes/chat-browser-panel-load";
import {
  PANE_PANEL_VIEWS,
  type PanePanelData,
  type PanePanelViewSource,
} from "../../pages/chat/panels/panel-views";
import { lazyComponent } from "../../shared/content-views/lazy-component";
import type { BrowserPanelInputs } from "./browser-panel";

/** The browser in the side region of a chat pane. */
export function paneBrowserInputs(data: PanePanelData): BrowserPanelInputs {
  return {
    embedded: true,
    get client() {
      return data.state.connected ? data.state.client : null;
    },
    get available() {
      return data.state.browserPanelAvailable;
    },
    get remoteAvailable() {
      const { connected, hello } = data.state;
      return isBrowserPanelAvailable({ phase: connected ? "connected" : "offline", hello });
    },
    get presented() {
      return data.browserPresented.isPresented();
    },
    get tabsInHeader() {
      return data.browserTabsInHeader;
    },
    get mobilePresentation() {
      return data.presentation === "mobile";
    },
    get fetchFavicon() {
      return resolveChatLinkFaviconFetcher(data.state);
    },
    get refreshOnPresentation() {
      return data.browserRefreshOnPresentation;
    },
    get agentId() {
      return data.agentId;
    },
    get sessionKey() {
      return data.state.sessionKey;
    },
    get preferredTab() {
      return data.preferredBrowserTab;
    },
    get sessionTabs() {
      return data.sessionBrowserTabs;
    },
    get resourceBasePath() {
      return data.state.resourceBasePath;
    },
    get authToken() {
      return resolveControlUiAuthToken(data.state);
    },
  };
}

const loadPanel = () => import("./browser-panel-host").then((module) => module.BrowserPanelHost);

/**
 * Hands the browser to the chat panes, which load its code when they first show it or are about to.
 * Import it from this file: index.ts also has the panel itself, which would then load together with
 * the page.
 */
export function provideChatBrowserPanel(): Provider {
  return {
    provide: PANE_PANEL_VIEWS,
    multi: true,
    useFactory: (): PanePanelViewSource => {
      inject(DestroyRef).onDestroy(registerChatBrowserPanelView(loadPanel));
      const panel = lazyComponent(loadPanel);
      return {
        slot: "browser",
        view: (data) => lazyPaneView(panel, { inputs: paneBrowserInputs(data) }),
      };
    },
  };
}
