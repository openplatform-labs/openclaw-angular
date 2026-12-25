import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { FocusDocumentService } from "../../shell/root/focus-document.service";
import { ReadinessService } from "../../shell/root/readiness.service";
import { createBareContext } from "../terminal/testing/bare-context";
import type { DesktopPanelElement } from "./desktop-panel";
import { FocusDesktop } from "./focus-desktop";
import { desktopEnvironment } from "./testing/desktop-fixtures";
import { createDesktopGateway, createSessionRoster } from "./testing/mount-panel";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

function mount(target: object) {
  const gateway = createDesktopGateway();
  const invalidate = vi.fn();
  const close = vi.fn();
  const panel = signal<object>({
    kind: "desktop",
    available: false,
    connected: false,
    client: null,
  });
  const sessions = { ...createSessionRoster(() => gateway.client), describe: vi.fn() };
  const runtimeConfig = { state: {} };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        useFactory: () => createBareContext({ sessions, runtimeConfig }),
      },
      { provide: FocusDocumentService, useValue: { panel, target, close } },
      { provide: ReadinessService, useValue: { invalidate } },
    ],
  });
  const fixture = TestBed.createComponent(FocusDesktop);
  TestBed.tick();
  const host: HTMLElement = fixture.nativeElement;
  const element = host.querySelector<DesktopPanelElement>("openclaw-desktop-panel")!;
  const connect = () => {
    panel.update((current) => ({
      ...current,
      available: true,
      connected: true,
      client: gateway.client,
    }));
  };
  return {
    ...gateway,
    fixture,
    host,
    element,
    connect,
    invalidate,
    close,
    sessions,
    runtimeConfig,
  };
}

it("fills the window with the machine of the address once there is one", async () => {
  const test = mount({
    kind: "desktop",
    selector: { kind: "source", value: desktopEnvironment.id },
    control: true,
  });
  expect(test.host.querySelector(".desktop-document")).toBeNull();
  expect(test.element.hasAttribute("documentmode")).toBe(true);
  expect(test.element.requestedSource).toBe(desktopEnvironment.id);
  expect(test.element.sessionKey).toBeNull();
  expect(test.element.documentControl).toBe(true);
  expect(test.element.sessions).toBe(test.sessions);
  expect(test.element.runtimeConfig).toBe(test.runtimeConfig);
  await test.fixture.whenStable();
  // The readiness of the page waits for this element.
  expect(test.invalidate).toHaveBeenCalled();

  test.connect();
  await vi.waitFor(() =>
    expect(test.request).toHaveBeenCalledWith(
      "desktop.observe",
      expect.objectContaining({ control: true }),
    ),
  );
  expect(test.host.querySelector(".desktop-document")).not.toBeNull();
});

it("looks for the machine of a session, and leads back", async () => {
  const test = mount({ kind: "desktop", selector: { kind: "session", value: "agent:main:main" } });
  expect(test.element.requestedSource).toBeNull();
  expect(test.element.sessionKey).toBe("agent:main:main");
  expect(test.element.documentControl).toBe(false);
  test.element.onDocumentClose?.();
  expect(test.close).toHaveBeenCalledOnce();
});

it("lists the machines for an address without one", async () => {
  const test = mount({ kind: "desktop" });
  test.connect();
  await vi.waitFor(() => expect(test.host.querySelector(".desktop-environment")).not.toBeNull());
  expect(test.request).toHaveBeenCalledWith("environments.list", expect.anything());
});
