import type {
  ControlUiLinkReaderDescriptor,
  ControlUiLinkReaderDocument,
} from "@openclaw-src/shared/control-ui-link-reader.js";

export const ITEM_READER: ControlUiLinkReaderDescriptor = {
  pluginId: "forge",
  id: "items",
  label: "Forge",
  linkReader: {
    hosts: ["forge.example"],
    pathPattern: "^/items/[1-9][0-9]*$",
    detailMethod: "forge.item",
    previewMethod: "forge.preview",
  },
};

export const itemUrl = (number: number) => `https://forge.example/items/${number}`;

export function itemDocument(number: number): ControlUiLinkReaderDocument {
  return {
    url: itemUrl(number),
    title: `Item ${number}`,
    badge: { label: "Open", tone: "positive" },
    body: "Description",
  };
}

/** The answer of `plugins.uiDescriptors`, which names the readers after the connection. */
export const readerCapabilities = {
  ok: true,
  descriptors: [],
  methods: ["forge.item", "forge.preview"],
  controlUiTabs: [],
  controlUiWidgetKinds: [],
  pluginSurfaceUrls: {},
  controlUiLinkReaders: [ITEM_READER],
};
