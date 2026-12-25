import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { DESKTOP_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { mountFrame } from "../../shell/frame/testing/frame-fixture";
import { ShellDesktop } from "./shell-desktop";
import { desktopEnvironment } from "./testing/desktop-fixtures";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(() => localStorage.clear());

async function mountShellDesktop(address = "/usage") {
  onTestFinished(installDialogPolyfill());
  const page = await mountFrame(address, {
    handlers: {
      "environments.list": () => ({ environments: [desktopEnvironment] }),
      // The Gateway offers what it can do, and the shell shows the desktop only then.
      "desktop.observe": () => ({}),
    },
  });
  await page.connect();
  const injector = createEnvironmentInjector(
    [{ provide: ShellFrame, useValue: page.frame }],
    TestBed.inject(EnvironmentInjector),
  );
  const desktop = createComponent(ShellDesktop, { environmentInjector: injector });
  const host: HTMLElement = desktop.location.nativeElement;
  page.frame.element.append(host);
  TestBed.inject(ApplicationRef).attachView(desktop.hostView);
  onTestFinished(() => {
    desktop.destroy();
    injector.destroy();
  });
  await page.fixture.whenStable();
  return { ...page, host, panel: () => host.querySelector("openclaw-desktop-panel") };
}

const toggle = () => window.dispatchEvent(new CustomEvent(DESKTOP_PANEL_TOGGLE_EVENT));

it("loads the dock for the first action, which then opens it", async () => {
  const { frame, host, panel } = await mountShellDesktop();
  expect(panel()).toBeNull();
  toggle();
  await vi.waitFor(() => expect(host.querySelector(".bp--right")).not.toBeNull(), 10_000);
  expect(frame.elements.desktopPanel).toBe(panel());
  expect(frame.pendingShellAction).toBeNull();
  expect(host.querySelector("openclaw-modal-dialog")).toBeNull();
  expect(host.hasAttribute("inert")).toBe(false);
  await vi.waitFor(() => expect(host.querySelector(".desktop-environment")).not.toBeNull());

  toggle();
  await vi.waitFor(() => expect(host.querySelector(".bp")).toBeNull());
  expect(panel()).not.toBeNull();
});

it("leaves the desktop to the Systems page, which shows it itself", async () => {
  const { frame, host, panel, context, fixture } = await mountShellDesktop("/systems");
  toggle();
  await fixture.whenStable();
  expect(frame.isShellComponentRequested("desktop")).toBe(false);
  expect(panel()).toBeNull();

  context.navigate("usage");
  await vi.waitFor(() => expect(frame.routeState.routeId).toBe("usage"));
  toggle();
  await vi.waitFor(() => expect(host.querySelector(".bp--right")).not.toBeNull(), 10_000);
  // The dock stays loaded on that page, and leaves its requests to it.
  context.navigate("systems");
  await vi.waitFor(() => expect(frame.routeState.routeId).toBe("systems"));
  await fixture.whenStable();
  expect(panel()).not.toBeNull();
  expect(host.querySelector(".bp")).toBeNull();
  toggle();
  await fixture.whenStable();
  expect(host.querySelector(".bp")).toBeNull();
});
