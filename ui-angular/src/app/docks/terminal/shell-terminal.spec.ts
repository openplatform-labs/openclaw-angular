import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TERMINAL_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { mountFrame } from "../../shell/frame/testing/frame-fixture";
import { TERMINAL_RENDERER } from "./renderer";
import { ShellTerminal } from "./shell-terminal";
import { createRendererDouble, forgetPanels } from "./testing/mount-panel";

prepareJsdomForCarbon();
beforeEach(forgetPanels);

async function mountShellTerminal() {
  onTestFinished(installDialogPolyfill());
  const page = await mountFrame("/usage", {
    handlers: {
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main" }],
      }),
      "terminal.open": () => ({}),
    },
  });
  await page.connect();
  Object.assign(page.context.config.current, { terminalEnabled: true });
  page.frame.invalidate();
  const injector = createEnvironmentInjector(
    [
      { provide: ShellFrame, useValue: page.frame },
      { provide: TERMINAL_RENDERER, useValue: createRendererDouble().renderer },
    ],
    TestBed.inject(EnvironmentInjector),
  );
  const terminal = createComponent(ShellTerminal, { environmentInjector: injector });
  const host: HTMLElement = terminal.location.nativeElement;
  page.frame.element.append(host);
  TestBed.inject(ApplicationRef).attachView(terminal.hostView);
  onTestFinished(() => {
    terminal.destroy();
    injector.destroy();
  });
  await page.fixture.whenStable();
  return { ...page, host };
}

it("loads the dock for the first action, which then opens it", async () => {
  const { frame, host } = await mountShellTerminal();
  expect(host.querySelector("openclaw-terminal-panel")).toBeNull();
  window.dispatchEvent(new CustomEvent(TERMINAL_PANEL_TOGGLE_EVENT));
  await vi.waitFor(
    () => expect(host.querySelector("openclaw-terminal-panel .tp--bottom")).not.toBeNull(),
    10_000,
  );
  expect(frame.terminalPanel).toBe(host.querySelector("openclaw-terminal-panel"));
  expect(frame.pendingShellAction).toBeNull();
  expect(host.querySelector("openclaw-modal-dialog")).toBeNull();
  expect(host.hasAttribute("inert")).toBe(false);
});
