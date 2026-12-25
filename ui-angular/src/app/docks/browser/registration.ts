import type { Injector } from "@angular/core";
import { createPanelViews } from "../../shell/frame/panel-views";
import type { ShellFrame } from "../../shell/frame/shell-frame";
import { createShellPart, type ShellPart } from "../../shell/frame/shell-part";
import type { BrowserPanelElement, BrowserPanelInputs } from "./browser-panel";

export type ShellBrowserPart<T> = {
  /** Loads the code of the panel when the frame first asks for it. */
  readonly part: ShellPart<T>;
  readonly inputs: BrowserPanelInputs;
  /** For `mounted` of the panel: the frame then repeats the action that asked for it. */
  mounted(element: BrowserPanelElement): () => void;
};

/** The browser dock of the shell. Call it in the shell, in an injection context. */
export function createShellBrowser<T>(options: {
  frame: ShellFrame;
  load: () => Promise<T>;
  injector?: Injector;
}): ShellBrowserPart<T> {
  const { frame } = options;
  const { browser } = createPanelViews(frame);
  return {
    part: createShellPart({ ...options, component: "browser" }),
    inputs: {
      get client() {
        return browser().client;
      },
      get available() {
        return browser().available;
      },
      get remoteAvailable() {
        return browser().remoteAvailable;
      },
      get suppressed() {
        return browser().suppressed;
      },
      get agentId() {
        return browser().agentId;
      },
      get resourceBasePath() {
        return browser().resourceBasePath;
      },
      get authToken() {
        return browser().authToken;
      },
    },
    mounted: (element) => frame.mountElement("browserPanel", element),
  };
}
