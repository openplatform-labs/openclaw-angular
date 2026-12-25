import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { GatewayService } from "../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { FocusDocumentService } from "../../shell/root/focus-document.service";
import { ReadinessService } from "../../shell/root/readiness.service";
import { ShellRootService } from "../../shell/root/shell-root.service";
import { createBareContext } from "../terminal/testing/bare-context";
import type { BrowserPanelElement } from "./browser-panel";
import { FocusBrowser } from "./focus-browser";
import {
  type BrowserAnswers,
  createBrowserGateway,
  forgetPanels,
  PAGE,
  stubPictures,
} from "./testing/mount-panel";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(forgetPanels);
beforeEach(stubPictures);

const TAB = { target: "host", profile: "work", targetId: PAGE.targetId };
const UNAVAILABLE =
  "Browser control is unavailable for this connection. Reconnect with browser access.";

function mount(tab: unknown = TAB, answers?: BrowserAnswers) {
  const gateway = createBrowserGateway(answers);
  const snapshot = signal({
    client: gateway.client,
    phase: "connecting",
    hello: null,
    lastError: null,
  } as unknown as ApplicationGatewaySnapshot);
  const invalidate = vi.fn();
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        useFactory: () =>
          createBareContext({
            gateway: { subscribeEvents: () => () => {}, connection: { token: "", password: "" } },
          }),
      },
      { provide: GatewayService, useValue: { snapshot } },
      { provide: ReadinessService, useValue: { invalidate } },
      { provide: ShellRootService, useValue: { startupStatus: signal(null) } },
      {
        provide: FocusDocumentService,
        useValue: {
          target: { kind: "browser", sessionKey: "agent:main:work", tab },
          offersClose: true,
          close,
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(FocusBrowser);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => fixture.nativeElement.remove());
  const host: HTMLElement = fixture.nativeElement;
  const publish = async (patch: Partial<ApplicationGatewaySnapshot>) => {
    snapshot.update((current) => ({ ...current, ...patch }));
    await fixture.whenStable();
  };
  const panel = host.querySelector<BrowserPanelElement>("openclaw-browser-panel")!;
  const message = () => host.querySelector("app-document-message")?.textContent ?? "";
  return { fixture, host, panel, publish, message, gateway, invalidate, close };
}

it("keeps its one tab while the messages follow the connection", async () => {
  const { fixture, host, panel, publish, message, invalidate, close } = mount();
  await fixture.whenStable();
  expect(panel.sessionTabs).toEqual([TAB]);
  expect(panel.fixedTab).toEqual(TAB);
  expect(panel.hidden).toBe(true);
  expect(host.querySelector("app-connecting-splash")).not.toBeNull();
  expect(message()).toBe("");
  // The readiness of the page waits for this element.
  expect(invalidate).toHaveBeenCalled();

  await publish({ phase: "connected", hello: gatewayHello([]) });
  expect(message()).toContain(UNAVAILABLE);
  expect(host.querySelector("app-document-message")!.getAttribute("role")).toBe("status");
  expect(host.querySelector("app-connecting-splash")).toBeNull();
  expect(panel.sessionTabs).toEqual([TAB]);
  host.querySelector<HTMLElement>("app-document-message button")!.click();
  expect(close).toHaveBeenCalledOnce();

  await publish({ phase: "reconnecting" });
  expect(message()).toBe("");
  expect(host.querySelector("openclaw-browser-panel")).toBe(panel);
});

it("shows the tab, in the session of the address, and no other", async () => {
  const { host, panel, publish, gateway } = mount();
  await publish({ phase: "connected", hello: gatewayHello(["browser.request"]) });
  await vi.waitFor(() => expect(host.querySelector(".bp-shot")).not.toBeNull());
  expect(panel.hidden).toBe(false);
  expect(host.querySelector("app-document-message")).toBeNull();
  expect(host.querySelector('[role="tablist"]')).toBeNull();
  const [tabs] = gateway.calls("/tabs");
  expect(tabs).toMatchObject({
    target: "host",
    query: { profile: "work" },
    tabScope: { sessionKey: "agent:main:work", referencedTabs: [TAB] },
  });
});

it.each([
  ["no tab", null],
  ["another kind of target", { ...TAB, target: "elsewhere" }],
  ["a node without a name", { ...TAB, target: "node" }],
  ["an id with spaces around it", { ...TAB, targetId: " raw-page " }],
])("refuses an address with %s", async (_name, tab) => {
  const { host, publish, message, gateway } = mount(tab);
  await publish({ phase: "connected", hello: gatewayHello(["browser.request"]) });
  expect(message()).toContain("This focused view is not supported.");
  expect(host.querySelector(".bp")).toBeNull();
  expect(gateway.request).not.toHaveBeenCalled();
});

it("says that the connection failed", async () => {
  const { publish, message } = mount();
  await publish({ phase: "offline", lastError: "Refused" });
  expect(message()).toContain(UNAVAILABLE);
});
