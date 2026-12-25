import { TestBed } from "@angular/core/testing";
import { HostedPanelIcon } from "../../chat/side-panel/region/panel-icons";
import { REGION_CONTEXT } from "../../chat/side-panel/region/region-context";
import { Browser } from "../../pages/chat/composer-state/substitutes/chat-browser-panel-load";
import { PANE_PANEL_VIEWS, type PanePanelData } from "../../pages/chat/panels/panel-views";
import { gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { BrowserPanelHost } from "./browser-panel-host";
import { paneBrowserInputs, provideChatBrowserPanel } from "./pane-browser";
import {
  createBrowserGateway,
  forgetPanels,
  mountPanel,
  stubPictures,
} from "./testing/mount-panel";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(forgetPanels);

function paneData() {
  const { client } = createBrowserGateway();
  const state = {
    client,
    connected: true,
    browserPanelAvailable: true,
    sessionKey: "agent:main:main",
    resourceBasePath: "/base",
    hello: gatewayHello(["browser.request"]),
    settings: { token: "pane-token" },
    password: "",
  };
  const data = {
    state,
    agentId: "main",
    presentation: "desktop",
    browserPresented: { isPresented: () => true },
    browserTabsInHeader: true,
    browserRefreshOnPresentation: false,
    preferredBrowserTab: undefined,
    sessionBrowserTabs: [{ target: "host", profile: "work", targetId: "raw-page" }],
  };
  // SAFETY: the browser reads only these members.
  return { state, client, data: data as unknown as PanePanelData };
}

it("hands the browser and its code to the panes", async () => {
  TestBed.configureTestingModule({ providers: [provideChatBrowserPanel()] });
  const [source] = TestBed.inject(PANE_PANEL_VIEWS);
  expect(source?.slot).toBe("browser");
  const { data } = paneData();
  expect(source?.view(data, "browser")).toMatchObject({
    inputs: { inputs: { inputs: { sessionKey: "agent:main:main" } } },
  });
  await expect(Browser.preload()).resolves.toBe(BrowserPanelHost);
});

it("follows the pane", () => {
  const { client, data, state } = paneData();
  const inputs = paneBrowserInputs(data);
  expect({ ...inputs }).toMatchObject({
    embedded: true,
    client,
    available: true,
    remoteAvailable: true,
    presented: true,
    tabsInHeader: true,
    mobilePresentation: false,
    refreshOnPresentation: false,
    agentId: "main",
    sessionKey: "agent:main:main",
    sessionTabs: [{ target: "host", profile: "work", targetId: "raw-page" }],
    resourceBasePath: "/base",
  });
  state.connected = false;
  expect(inputs.client).toBeNull();
  expect(inputs.remoteAvailable).toBe(false);
});

it("needs the permission and a Gateway that offers a browser", () => {
  const { data, state } = paneData();
  const inputs = paneBrowserInputs(data);
  state.hello = gatewayHello([]);
  expect(inputs.remoteAvailable).toBe(false);
  state.hello = gatewayHello(["browser.request"], ["operator.read"]);
  expect(inputs.remoteAvailable).toBe(false);
});

it("publishes tabs whose icons the header of the pane can draw", async () => {
  stubPictures();
  TestBed.configureTestingModule({
    providers: [{ provide: REGION_CONTEXT, useValue: { fetchFavicon: () => undefined } }],
  });
  const { element, page } = mountPanel({ embedded: true, presented: true, tabsInHeader: true });
  await page();
  const [tab] = element.hostedTabs;
  expect(tab?.label).toBe("Page");
  const icon = TestBed.createComponent(HostedPanelIcon);
  icon.componentRef.setInput("tab", { ...tab, favicon: null });
  await icon.whenStable();
  const { nativeElement }: { nativeElement: Element } = icon;
  expect(nativeElement.querySelector("svg > *")).not.toBeNull();
});
