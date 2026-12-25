import { ApplicationRef, createComponent, type EnvironmentInjector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { REGISTER_PANEL_HOST } from "../../chat/side-panel/region/panel-host";
import { createPageInjector } from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { PANE_PANEL_VIEWS, type PanePanelData } from "../../pages/chat/panels/panel-views";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { createBareContext } from "../terminal/testing/bare-context";
import type { DesktopPanelElement } from "./desktop-panel";
import { provideChatDesktopPanel } from "./pane-desktop";
import { desktopEnvironment } from "./testing/desktop-fixtures";
import { createDesktopGateway, createSessionRoster } from "./testing/mount-panel";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

it("loads the panel for the pane, and hands it to the region", async () => {
  const { client, request } = createDesktopGateway();
  const register = vi.fn((_element: HTMLElement) => () => {});
  TestBed.configureTestingModule({ providers: [provideChatDesktopPanel()] });
  const [source] = TestBed.inject(PANE_PANEL_VIEWS);
  const presented = signal(false);
  const expanded = signal(false);
  const onToggleDesktopExpanded = vi.fn();
  // SAFETY: the desktop reads only these members.
  const data = {
    state: { client, connected: true, sessionKey: "agent:main:main" },
    presentation: "desktop",
    desktopAvailable: true,
    desktopPresented: { isPresented: presented },
    desktopRefreshOnPresentation: undefined,
    desktopSource: desktopEnvironment.id,
    desktopRuntimeConfig: undefined,
    get desktopExpanded() {
      return expanded();
    },
    onToggleDesktopExpanded,
    desktopFocusHref: "/focus/desktop?session=main",
  } as unknown as PanePanelData;
  expect(source?.slot).toBe("desktop");
  const view = source!.view(data, "desktop");
  if (!("component" in view)) {
    throw new Error("The desktop is a component");
  }
  const roster = createSessionRoster(() => client);
  const injector = createPageInjector([
    { provide: APPLICATION_CONTEXT, useFactory: () => createBareContext({ sessions: roster }) },
    { provide: REGISTER_PANEL_HOST, useValue: register },
  ]);
  const pane = createComponent(view.component, {
    environmentInjector: injector as EnvironmentInjector,
  });
  for (const [name, value] of Object.entries(view.inputs ?? {})) {
    pane.setInput(name, value);
  }
  const element: HTMLElement = pane.location.nativeElement;
  document.body.append(element);
  TestBed.inject(ApplicationRef).attachView(pane.hostView);
  onTestFinished(() => {
    pane.destroy();
    element.remove();
  });
  const panel = () => element.querySelector<DesktopPanelElement>("openclaw-desktop-panel")!;
  await vi.waitFor(() => expect(panel()).not.toBeNull(), 10_000);
  await vi.waitFor(() => expect(register).toHaveBeenCalledExactlyOnceWith(panel()));
  expect(panel().hasAttribute("data-chat-autotype-exempt")).toBe(true);
  expect(panel().sessionKey).toBe("agent:main:main");
  expect(panel().refreshOnPresentation).toBe(true);
  expect(panel().presentation).toMatchObject({
    platform: "desktop",
    expanded: false,
    onToggleExpanded: onToggleDesktopExpanded,
    openWindowHref: "/focus/desktop?session=main",
  });
  expect(request).not.toHaveBeenCalled();

  expanded.set(true);
  presented.set(true);
  await vi.waitFor(() =>
    expect(request).toHaveBeenCalledWith("desktop.observe", expect.anything()),
  );
  expect(panel().presentation?.expanded).toBe(true);
});
