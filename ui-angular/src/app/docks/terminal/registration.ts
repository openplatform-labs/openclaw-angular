import type { Injector, Provider, Type } from "@angular/core";
import type { ShellFrame } from "../../shell/frame/shell-frame";
import { createPanelViews as createFramePanelViews } from "../../shell/frame/panel-views";
import { createShellPart, type ShellPart } from "../../shell/frame/shell-part";
import type { FocusDocumentService } from "../../shell/root/focus-document.service";
import {
  PANE_PANEL_VIEWS,
  type PanePanelData,
  type PanePanelViewSource,
} from "../../pages/chat/panels/panel-views";
import type { TerminalPanelElement, TerminalPanelInputs } from "./terminal-panel";

/** The input of the component that draws a panel, which hands it to `createTerminalPanel`. */
export type TerminalPanelComponentInputs = {
  readonly inputs: TerminalPanelInputs;
  readonly mounted?: (element: TerminalPanelElement) => () => void;
};

/**
 * The terminal in the side region of a chat pane. `openingInput` comes from the part that loads the
 * code of the panel, see `createTerminalOpeningInput`.
 */
export function paneTerminalInputs(
  data: PanePanelData,
  openingInput?: TerminalPanelInputs["openingInput"],
): TerminalPanelInputs {
  return {
    embedded: true,
    openingInput,
    get mobile() {
      return data.presentation === "mobile";
    },
    get tabsInHeader() {
      return data.terminalTabsInHeader;
    },
    get onClose() {
      return data.onCloseTerminal;
    },
    get client() {
      return data.state.client;
    },
    get gatewayConnected() {
      return data.state.connected;
    },
    get available() {
      return data.state.terminalAvailable;
    },
    get agentId() {
      return data.agentId;
    },
    get sessionKey() {
      return data.state.sessionKey;
    },
    get themeMode() {
      return data.themeMode;
    },
    get basePath() {
      return data.state.basePath;
    },
  };
}

/**
 * Hands a panel to the chat panes. `component` has the inputs of TerminalPanelComponentInputs. The
 * application uses `provideChatTerminalPanel()` of pane-terminal.ts, which loads the panel later.
 */
export function provideTerminalPanePanel(component: Type<unknown>): Provider {
  const source: PanePanelViewSource = {
    slot: "terminal",
    view: (data) => ({
      component,
      inputs: { inputs: paneTerminalInputs(data) } satisfies TerminalPanelComponentInputs,
    }),
  };
  return { provide: PANE_PANEL_VIEWS, multi: true, useValue: source };
}

export type ShellTerminal<T> = {
  /** Loads the code of the panel when the frame first asks for it. */
  readonly part: ShellPart<T>;
  readonly inputs: TerminalPanelInputs;
  /** For `mounted` of the panel: the frame then repeats the action that asked for it. */
  mounted(element: TerminalPanelElement): () => void;
};

/** The terminal dock of the shell. Call it in the shell, in an injection context. */
export function createShellTerminal<T>(options: {
  frame: ShellFrame;
  load: () => Promise<T>;
  injector?: Injector;
}): ShellTerminal<T> {
  const { frame } = options;
  const { terminal } = createFramePanelViews(frame);
  return {
    part: createShellPart({ ...options, component: "terminal" }),
    inputs: {
      get client() {
        return terminal().client;
      },
      get gatewayConnected() {
        return terminal().gatewayConnected;
      },
      get available() {
        return terminal().available;
      },
      get agentId() {
        return terminal().agentId;
      },
      get sessionKey() {
        return terminal().sessionKey;
      },
      get suppressed() {
        return terminal().suppressed;
      },
      get mobile() {
        return terminal().mobile;
      },
      get themeMode() {
        return terminal().themeMode;
      },
      get basePath() {
        return terminal().basePath;
      },
    },
    mounted: (element) => frame.mountElement("terminalPanel", element),
  };
}

/** The window of /focus/terminal, while the document shows that panel. */
export function focusTerminalInputs(
  focus: Pick<FocusDocumentService, "panel">,
  themeMode: () => TerminalPanelInputs["themeMode"],
): TerminalPanelInputs {
  const panel = () => {
    const current = focus.panel();
    return current?.kind === "terminal" ? current : null;
  };
  return {
    fullscreen: true,
    get client() {
      return panel()?.client;
    },
    get gatewayConnected() {
      return panel()?.connected ?? false;
    },
    get available() {
      return panel()?.available;
    },
    get agentId() {
      return panel()?.agentId;
    },
    get themeMode() {
      return themeMode();
    },
  };
}
