import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TERMINAL_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { createPanelsFixture } from "../../pages/chat/panels/testing/pane-panels-fixture";
import { PANE_PANEL_VIEWS } from "../../pages/chat/panels/panel-views";
import { mountFrame } from "../../shell/frame/testing/frame-fixture";
import type { FocusDocumentService } from "../../shell/root/focus-document.service";
import {
  createShellTerminal,
  focusTerminalInputs,
  paneTerminalInputs,
  provideTerminalPanePanel,
} from "./registration";
import {
  createGatewayDouble,
  createRendererDouble,
  forgetPanels,
  mountPanel,
} from "./testing/mount-panel";
import { TestTerminalPanel } from "./testing/test-panel.component";

beforeEach(forgetPanels);

describe("the terminal of a chat pane", () => {
  async function paneFixture() {
    const pane = await createPanelsFixture({ slots: ["terminal"] });
    pane.host.terminalAvailable = true;
    await pane.settle();
    return pane;
  }

  it("hands its view to the panels of the pane", async () => {
    const pane = await paneFixture();
    expect(pane.definition("terminal")).toMatchObject({ available: true });
    const data = pane.data();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTerminalPanePanel(TestTerminalPanel)] });
    const [source] = TestBed.inject(PANE_PANEL_VIEWS);
    expect(source?.slot).toBe("terminal");
    expect(source?.view(data, "terminal")).toMatchObject({ component: TestTerminalPanel });
  });

  it("follows the pane, and closes through it", async () => {
    const pane = await paneFixture();
    const { renderer } = createRendererDouble();
    const inputs = paneTerminalInputs(pane.data());
    expect(inputs).toMatchObject({ embedded: true, sessionKey: "agent:main:main" });
    pane.host.terminalAvailable = false;
    const { panel, element } = mountPanel(inputs, { renderer });
    await vi.waitFor(() => expect(panel.attached()).toBe(true));
    expect(element.terminalPanelOpen).toBe(false);
    pane.host.terminalAvailable = true;
    await vi.waitFor(() => expect(element.terminalPanelOpen).toBe(true));
    expect(element.onClose).toBe(pane.data().onCloseTerminal);
  });
});

describe("the terminal dock of the shell", () => {
  const handlers = {
    "agents.list": () => ({
      defaultId: "main",
      mainKey: "main",
      scope: "per-sender",
      agents: [{ id: "main" }],
    }),
    "terminal.open": () => ({}),
  };

  it("loads for the shortcut, and then opens for it", async () => {
    const { frame, fixture, connect, context } = await mountFrame("/usage", { handlers });
    await connect();
    Object.assign(context.config.current, { terminalEnabled: true });
    frame.invalidate();
    await fixture.whenStable();
    const load = vi.fn(async () => TestTerminalPanel);
    const terminal = TestBed.runInInjectionContext(() => createShellTerminal({ frame, load }));
    await fixture.whenStable();
    expect(load).not.toHaveBeenCalled();
    window.dispatchEvent(new CustomEvent(TERMINAL_PANEL_TOGGLE_EVENT));
    await vi.waitFor(() => expect(terminal.part.view()).toMatchObject({ status: "ready" }));

    const { renderer } = createRendererDouble();
    const { element, destroy } = mountPanel(terminal.inputs, {
      renderer,
      parent: frame.element,
      mounted: (panel) => terminal.mounted(panel),
    });
    await vi.waitFor(() => expect(element.terminalPanelOpen).toBe(true));
    expect(frame.pendingShellAction).toBeNull();
    expect(frame.terminalPanel).toBe(element);
    expect(element.agentId).toBe("main");
    destroy();
    expect(frame.terminalPanel).toBeUndefined();
  });
});

describe("the terminal window", () => {
  type Panel = NonNullable<ReturnType<FocusDocumentService["panel"]>>;

  it("shows the terminal of the focus document, and nothing for the desktop", () => {
    const { client } = createGatewayDouble();
    const panel = signal({
      kind: "terminal",
      available: true,
      connected: true,
      client,
      agentId: "main",
      connecting: false,
      unavailable: false,
    } as unknown as Panel);
    const inputs = focusTerminalInputs({ panel }, () => "light");
    expect(inputs).toMatchObject({
      fullscreen: true,
      client,
      available: true,
      gatewayConnected: true,
      agentId: "main",
      themeMode: "light",
    });
    panel.update((current) => ({ ...current, kind: "desktop" }));
    expect(inputs.client).toBeUndefined();
    expect(inputs.available).toBeUndefined();
    expect(inputs.gatewayConnected).toBe(false);
  });
});
