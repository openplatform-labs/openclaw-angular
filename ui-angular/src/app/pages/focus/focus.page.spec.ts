import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { TERMINAL_RENDERER } from "../../docks/terminal/renderer";
import { createBareContext } from "../../docks/terminal/testing/bare-context";
import { createRendererDouble, forgetPanels } from "../../docks/terminal/testing/mount-panel";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { FocusDocumentService } from "../../shell/root/focus-document.service";
import { ReadinessService } from "../../shell/root/readiness.service";
import { ShellRootService } from "../../shell/root/shell-root.service";
import { FocusPage } from "./focus.page";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(() => i18n.setLocale("en"));
beforeEach(forgetPanels);

function mount(document: {
  target: { kind: string } | null;
  panel?: { kind: string; available: boolean } | null;
  dashboard?: { kind: string };
  offersClose?: boolean;
}) {
  const panel = signal(document.panel ?? null);
  const dashboard = signal(document.dashboard ?? { kind: "loading" });
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: FocusDocumentService,
        useValue: { offersClose: true, ...document, panel, dashboard, close },
      },
      { provide: ShellRootService, useValue: { startupStatus: signal(null) } },
      { provide: ReadinessService, useValue: { invalidate: () => {} } },
      {
        provide: GatewayService,
        useValue: { snapshot: signal({ phase: "connecting", client: null, lastError: null }) },
      },
      { provide: TERMINAL_RENDERER, useValue: createRendererDouble().renderer },
      {
        provide: APPLICATION_CONTEXT,
        useFactory: () =>
          createBareContext({
            theme: { subscribe: () => () => {}, settings: {}, resolvedMode: "light" },
            gateway: { subscribeEvents: () => () => {}, connection: {} },
          }),
      },
    ],
  });
  const fixture = TestBed.createComponent(FocusPage);
  fixture.componentRef.setInput("routeId", "focus");
  TestBed.tick();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, panel, dashboard, close };
}

it("opens the terminal", async () => {
  const { host } = mount({
    target: { kind: "terminal" },
    panel: { kind: "terminal", available: false },
  });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(host.querySelector("app-focus-terminal openclaw-terminal-panel")).not.toBeNull();
  });
  expect(host.querySelector('[role="alert"]')).toBeNull();
});

it("opens the dashboard, which waits until its session is found", async () => {
  const { host } = mount({ target: { kind: "dashboard" } });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(host.querySelector("app-focus-dashboard")).not.toBeNull();
  });
  // The cover of the document speaks until then.
  expect(host.querySelector("openclaw-board-document")).toBeNull();
  expect(host.querySelector('[role="alert"]')).toBeNull();
});

it("says that it cannot show what this version does not know, and leads back", () => {
  const { host, panel, close } = mount({
    target: { kind: "hologram" },
    panel: { kind: "hologram", available: false },
  });
  // The cover of the document speaks until then.
  expect(host.textContent.trim()).toBe("");
  panel.set({ kind: "hologram", available: true });
  TestBed.tick();
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(
    "This focused view is not supported.",
  );
  host.querySelector("button")?.click();
  expect(close).toHaveBeenCalledOnce();
});

it("leaves the way back to the native app, whose window has its own button", () => {
  const { host } = mount({ target: { kind: "hologram" }, offersClose: false });
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  expect(host.querySelector("button")).toBeNull();
});

it("opens the desktop", async () => {
  const { host } = mount({
    target: { kind: "desktop" },
    panel: { kind: "desktop", available: false },
  });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(host.querySelector("app-focus-desktop openclaw-desktop-panel")).not.toBeNull();
  });
  expect(host.querySelector('[role="alert"]')).toBeNull();
});

it("opens the browser, which speaks about the connection itself", async () => {
  const { host } = mount({ target: { kind: "browser" } });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(host.querySelector("app-focus-browser openclaw-browser-panel")).not.toBeNull();
  });
  expect(host.querySelector("app-focus-browser app-connecting-splash")).not.toBeNull();
  expect(host.querySelector('[role="alert"]')).toBeNull();
});
