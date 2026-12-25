import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { FocusDocumentService } from "../../shell/root/focus-document.service";
import { ReadinessService } from "../../shell/root/readiness.service";
import { FocusTerminal } from "./focus-terminal";
import { TERMINAL_RENDERER } from "./renderer";
import type { TerminalPanelElement } from "./terminal-panel";
import { createBareContext } from "./testing/bare-context";
import { createGatewayDouble, createRendererDouble, forgetPanels } from "./testing/mount-panel";

prepareJsdomForCarbon();
beforeEach(forgetPanels);

beforeEach(() => {
  // jsdom has no popovers, which the notices use.
  Object.assign(HTMLElement.prototype, { showPopover: () => {}, hidePopover: () => {} });
  onTestFinished(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
    Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
  });
});

it("fills the window with the terminal once it is available", async () => {
  const { client } = createGatewayDouble();
  const invalidate = vi.fn();
  const panel = signal({
    kind: "terminal",
    available: false,
    connected: false,
    client,
    agentId: "main",
  });
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        useFactory: () =>
          createBareContext({
            theme: { subscribe: () => () => {}, settings: {}, resolvedMode: "light" },
          }),
      },
      { provide: TERMINAL_RENDERER, useValue: createRendererDouble().renderer },
      { provide: FocusDocumentService, useValue: { panel } },
      { provide: ReadinessService, useValue: { invalidate } },
    ],
  });
  const fixture = TestBed.createComponent(FocusTerminal);
  const host: HTMLElement = fixture.nativeElement;
  const element = host.querySelector<TerminalPanelElement>("openclaw-terminal-panel")!;
  await fixture.whenStable();
  expect(host.querySelector(".tp")).toBeNull();
  expect(element.themeMode).toBe("light");
  // The readiness of the page waits for this element.
  expect(invalidate).toHaveBeenCalled();

  panel.update((current) => ({ ...current, available: true, connected: true }));
  await vi.waitFor(() => expect(element.hostedTabs[0]?.className).toBe("is-live"));
  await fixture.whenStable();
  expect(host.querySelector(".tp--fullscreen")).not.toBeNull();
  expect(element.hasAttribute("fullscreen")).toBe(true);
  expect(host.querySelector(".tp-dock-modes")).toBeNull();
  expect(host.querySelector("openclaw-toast-host")).not.toBeNull();
});
