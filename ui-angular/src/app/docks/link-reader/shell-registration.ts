import type { Injector } from "@angular/core";
import { createPanelViews } from "../../shell/frame/panel-views";
import type { ShellFrame } from "../../shell/frame/shell-frame";
import { createShellPart, type ShellPart } from "../../shell/frame/shell-part";
import type { LinkReaderPanelElement } from "./panel/link-reader-panel";
import type { LinkReaderPanelInputs } from "./panel/panel-inputs";

export type ShellLinkReaderPart<T> = {
  /** Loads the code of the panel when the frame first asks for it. */
  readonly part: ShellPart<T>;
  readonly inputs: LinkReaderPanelInputs;
  /** For `mounted` of the panel: the frame then repeats the action that asked for it. */
  mounted(element: LinkReaderPanelElement): () => void;
};

/** The link reader dock of the shell. Call it in the shell, in an injection context. */
export function createShellLinkReader<T>(options: {
  frame: ShellFrame;
  load: () => Promise<T>;
  injector?: Injector;
}): ShellLinkReaderPart<T> {
  const { frame } = options;
  const { linkReader } = createPanelViews(frame);
  return {
    part: createShellPart({ ...options, component: "link-reader" }),
    inputs: {
      get client() {
        return linkReader().client;
      },
      get available() {
        return linkReader().available;
      },
      get readers() {
        return linkReader().readers;
      },
      get agentId() {
        return linkReader().agentId ?? undefined;
      },
      get suppressed() {
        return linkReader().suppressed;
      },
    },
    mounted: (element) => frame.mountElement("linkReaderPanel", element),
  };
}
