import { LinkReaderPrefetchOwner } from "@ui/components/link-reader-prefetch-owner.ts";
import type { LinkPreviewLoader } from "../../chat/transcript/view/transcript-surface";
import type { PanePanelData } from "../../pages/chat/panels/panel-views";
import type { LinkReaderPanelInputs } from "./panel/panel-inputs";

/** The link reader in the side region of a chat pane. */
export function paneLinkReaderInputs(data: PanePanelData): LinkReaderPanelInputs {
  return {
    embedded: true,
    get mobile() {
      return data.presentation === "mobile";
    },
    get client() {
      return data.state.client;
    },
    get available() {
      return data.state.connected;
    },
    get readers() {
      return data.linkReaders;
    },
    get agentId() {
      return data.agentId ?? undefined;
    },
    get sessionKey() {
      return data.state.sessionKey;
    },
    get presented() {
      return data.linkReaderPresented.isPresented();
    },
    get tabsInHeader() {
      return data.linkReaderTabsInHeader ?? true;
    },
    get onClose() {
      return data.onCloseLinkReader;
    },
    get onScrollPortRef() {
      return data.onScrollPortRef;
    },
  };
}

/** For `createLinkPreviews` of a transcript: loads the previews of the links on the screen. */
export function createTranscriptLinkPreviews(): LinkPreviewLoader {
  let connected = true;
  const owner = new LinkReaderPrefetchOwner(() => connected);
  return {
    update: (root, sessionKey, presented, live) => owner.update(root, sessionKey, presented, live),
    disconnect: () => {
      connected = false;
      owner.disconnect();
    },
  };
}
