import { TestBed } from "@angular/core/testing";
import { iconData } from "@ui/components/icon-data.ts";
import { gatewayClient } from "../../core/adapters/testing/gateway-fixture";
import { PANE_PANEL_VIEWS, type PanePanelData } from "../../pages/chat/panels/panel-views";
import { provideChatLinkReaderPanel, withIconData } from "./pane-link-reader";
import type { LinkReaderPanelElement } from "./panel/link-reader-panel";
import { paneLinkReaderInputs } from "./registration";
import { ITEM_READER, itemUrl } from "./testing/reader-fixture";

function paneData() {
  const client = gatewayClient();
  const state = { client, connected: true, sessionKey: "agent:main:main" };
  const data = {
    state,
    agentId: "main",
    presentation: "desktop",
    linkReaders: [ITEM_READER],
    linkReaderPresented: { isPresented: () => true },
    linkReaderTabsInHeader: false,
    onCloseLinkReader: vi.fn(),
    onScrollPortRef: vi.fn(),
  };
  // SAFETY: the link reader reads only these members.
  return { state, client, data, panel: data as unknown as PanePanelData };
}

it("hands the link reader to the panes", () => {
  TestBed.configureTestingModule({ providers: [provideChatLinkReaderPanel()] });
  const [source] = TestBed.inject(PANE_PANEL_VIEWS);
  expect(source?.slot).toBe("link-reader");
  expect(source?.view(paneData().panel, "link-reader")).toMatchObject({
    inputs: { inputs: { inputs: { sessionKey: "agent:main:main" } } },
  });
});

it("gives the header of the pane the data of its icons", () => {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const tabs = [
    { id: "one", label: "Item 1", url: itemUrl(1), icon },
    { id: "two", label: "New reader tab", icon },
  ];
  const element = Object.defineProperty(document.createElement("div"), "hostedTabs", {
    configurable: true,
    get: () => tabs,
  });
  const readers = [{ ...ITEM_READER, icon: "github" }];
  // SAFETY: only the tabs and the readers are used.
  const panel = Object.assign(element, { readers }) as unknown as LinkReaderPanelElement;
  const release = withIconData(panel);
  expect(panel.hostedTabs).toEqual([
    { ...tabs[0], icon: iconData.github },
    { ...tabs[1], icon: iconData.link },
  ]);
  release();
  expect(panel.hostedTabs).toBe(tabs);
});

it("follows the pane", () => {
  const { client, data, panel, state } = paneData();
  const inputs = paneLinkReaderInputs(panel);
  expect({ ...inputs }).toMatchObject({
    embedded: true,
    mobile: false,
    client,
    available: true,
    readers: [ITEM_READER],
    agentId: "main",
    sessionKey: "agent:main:main",
    presented: true,
    tabsInHeader: false,
    onClose: data.onCloseLinkReader,
    onScrollPortRef: data.onScrollPortRef,
  });
  state.connected = false;
  data.presentation = "mobile";
  expect(inputs.available).toBe(false);
  expect(inputs.mobile).toBe(true);
});
