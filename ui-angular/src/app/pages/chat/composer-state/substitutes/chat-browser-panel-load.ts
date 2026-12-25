import { isBrowserPanelAvailable } from "@ui/app/panel-availability.ts";
import type { SidebarPanelDefinitionParams } from "@ui/pages/chat/chat-pane-embedded-types.ts";

type SessionTabList = typeof import("@ui/components/browser/browser-session-tab-list.ts");

let loading: Promise<SessionTabList> | undefined;
let loaded: SessionTabList | undefined;
let loadView: (() => Promise<unknown>) | undefined;

function loadSessionTabList(): Promise<SessionTabList> {
  return (loading ??= import("@ui/components/browser/browser-session-tab-list.ts").then(
    (module) => (loaded = module),
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  ));
}

/** Called once by the chat routes with the lazy import of the Angular Browser panel. */
export function registerChatBrowserPanelView(load: () => Promise<unknown>): () => void {
  loadView = load;
  return () => {
    if (loadView === load) {
      loadView = undefined;
    }
  };
}

/**
 * Substitute for ui/src/pages/chat/chat-browser-panel-load.ts. Callers only warm the panel through
 * it; the sidebar renders the component itself. Preloading rejects while no view is registered.
 */
export const Browser = {
  async preload(): Promise<unknown> {
    if (!loadView) {
      throw new Error("The Browser panel view is not registered.");
    }
    const [view] = await Promise.all([loadView(), loadSessionTabList()]);
    return view;
  },
};

/** Reads the session's tabs ahead of the panel, for the connection and session that asked. */
export function prepareChatBrowserPanel(props: SidebarPanelDefinitionParams): void {
  const { state } = props;
  if (!state.browserPanelAvailable) {
    return;
  }
  const { client, sessionKey } = state;
  if (client && state.connected && sessionKey.trim()) {
    const generation = client.connectionGeneration;
    const prepare = ({ sessionBrowserTabList }: SessionTabList) => {
      if (
        state.client === client &&
        state.sessionKey === sessionKey &&
        client.connectionGeneration === generation &&
        state.connected &&
        isBrowserPanelAvailable({ phase: "connected", hello: state.hello })
      ) {
        void sessionBrowserTabList(
          "prepare",
          client,
          sessionKey,
          props.preferredBrowserTab?.tab,
          props.sessionBrowserTabs ?? [],
        );
      }
    };
    if (loaded) {
      prepare(loaded);
    } else {
      void loadSessionTabList()
        .then(prepare)
        .catch(() => {});
    }
  }
  if (loadView) {
    void Browser.preload().catch(() => {});
  }
}
