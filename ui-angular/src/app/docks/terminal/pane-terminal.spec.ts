import { ApplicationRef, createComponent, EnvironmentInjector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { REGISTER_PANEL_HOST } from "../../chat/side-panel/region/panel-host";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { createPageInjector } from "../../core/adapters/testing/gateway-fixture";
import { PANE_PANEL_VIEWS, type PanePanelData } from "../../pages/chat/panels/panel-views";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { PaneTerminal, provideChatTerminalPanel } from "./pane-terminal";
import { TERMINAL_RENDERER } from "./renderer";
import type { TerminalPanelElement } from "./terminal-panel";
import { createBareContext } from "./testing/bare-context";
import { createGatewayDouble, createRendererDouble, forgetPanels } from "./testing/mount-panel";

prepareJsdomForCarbon();
beforeEach(forgetPanels);

function mountPane() {
  const { client } = createGatewayDouble();
  const { renderer, created } = createRendererDouble();
  const register = vi.fn((_element: HTMLElement) => () => {});
  TestBed.configureTestingModule({ providers: [provideChatTerminalPanel()] });
  const [source] = TestBed.inject(PANE_PANEL_VIEWS);
  const state = signal({
    client,
    connected: true,
    terminalAvailable: true,
    sessionKey: "agent:main:main",
    basePath: "",
  });
  // SAFETY: the terminal reads only these members.
  const data = {
    get state() {
      return state();
    },
    agentId: "main",
    themeMode: "dark",
    presentation: "desktop",
    terminalTabsInHeader: true,
    onCloseTerminal: vi.fn(),
  } as unknown as PanePanelData;
  const view = source!.view(data, "terminal");
  if (!("component" in view)) {
    throw new Error("The terminal is a component");
  }
  const environmentInjector = createPageInjector([
    { provide: APPLICATION_CONTEXT, useFactory: () => createBareContext() },
    { provide: TERMINAL_RENDERER, useValue: renderer },
    { provide: REGISTER_PANEL_HOST, useValue: register },
  ]);
  const pane = createComponent(PaneTerminal, {
    environmentInjector: environmentInjector as EnvironmentInjector,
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
  const panel = () => element.querySelector<TerminalPanelElement>("openclaw-terminal-panel");
  return { source, view, element, panel, register, created };
}

it("loads the panel for the pane, and hands it to the region", async () => {
  const { source, view, panel, register } = mountPane();
  expect(source?.slot).toBe("terminal");
  expect(view).toMatchObject({ component: PaneTerminal });
  await vi.waitFor(() => expect(panel()).not.toBeNull(), 10_000);
  await vi.waitFor(() => expect(panel()!.hostedTabs[0]?.className).toBe("is-live"));
  expect(panel()!.embedded).toBe(true);
  expect(panel()!.sessionKey).toBe("agent:main:main");
  expect(register).toHaveBeenCalledExactlyOnceWith(panel());
});

it("remembers what the person typed while the panel loaded", async () => {
  const { panel, created } = mountPane();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
  await vi.waitFor(() => expect(panel()?.hostedTabs[0]?.className).toBe("is-live"), 10_000);
  await vi.waitFor(() =>
    expect(panel()!.querySelector(".tp-viewport")?.getAttribute("aria-hidden")).toBe("false"),
  );
  expect(panel()!.openingInput?.interacted).toBe(true);
  expect(created[0]!.emulator.terminal.focus).not.toHaveBeenCalled();
});
