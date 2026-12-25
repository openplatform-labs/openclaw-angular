import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  CUSTODIAN_PANEL_TOGGLE_EVENT,
  HOME_PANEL_TOGGLE_EVENT,
} from "@ui/components/panel-toggle-contract.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { mountFrame } from "../../shell/frame/testing/frame-fixture";
import "../link-reader/testing/page.setup";
import type { AssistantPanelElement } from "./assistant-panel";
import { ShellAssistant } from "./shell-assistant";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

async function mountShellAssistant(path = "/usage", { before }: { before?: () => void } = {}) {
  onTestFinished(installDialogPolyfill());
  const page = await mountFrame(path, {
    handlers: {
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main", name: "Molty" }],
      }),
      "chat.history": () => ({ sessionKey: "agent:main:main", messages: [] }),
      "chat.send": () => ({}),
      "openclaw.chat": () => ({ sessionId: "ask", reply: "Ready.", action: "none" }),
      "openclaw.chat.history": () => ({ turns: [] }),
    },
  });
  await page.connect();
  before?.();
  const injector = createEnvironmentInjector(
    [{ provide: ShellFrame, useValue: page.frame }],
    TestBed.inject(EnvironmentInjector),
  );
  const assistant = createComponent(ShellAssistant, { environmentInjector: injector });
  const host: HTMLElement = assistant.location.nativeElement;
  page.frame.element.append(host);
  TestBed.inject(ApplicationRef).attachView(assistant.hostView);
  onTestFinished(() => {
    assistant.destroy();
    injector.destroy();
  });
  const panel = () => host.querySelector<AssistantPanelElement>("openclaw-assistant-panel");
  await vi.waitFor(() => expect(page.frame.elements.assistantPanel).toBe(panel()), 10_000);
  await page.fixture.whenStable();
  const toggle = (event: string, detail?: object) =>
    window.dispatchEvent(new CustomEvent(event, { detail, cancelable: true }));
  return { ...page, host, panel: () => panel()!, toggle };
}

it("has the panel ready, closed, without its conversations", async () => {
  const { host, panel, context } = await mountShellAssistant();
  expect(panel().assistantPanelOpen).toBe(false);
  expect(host.querySelector<HTMLElement>("section")!.hidden).toBe(true);
  expect(host.querySelector("section")!.getAttribute("aria-label")).toBe("Assistant sidebar");
  expect(host.querySelector("openclaw-assistant-panel-content")).toBeNull();
  expect(host.hasAttribute("inert")).toBe(false);
  // Plugins open sessions through the dock, whether or not Home and Ask are there.
  expect(context.assistantDock.openSessionKey).toBeNull();
});

it("repeats what was asked for before it was there", async () => {
  const { host, panel } = await mountShellAssistant("/usage", {
    before: () =>
      window.dispatchEvent(new CustomEvent(CUSTODIAN_PANEL_TOGGLE_EVENT, { cancelable: true })),
  });
  await vi.waitFor(() => expect(panel().assistantPanelOpen).toBe(true));
  await vi.waitFor(
    () => expect(host.querySelector("openclaw-custodian-surface")).not.toBeNull(),
    10_000,
  );
}, 20_000);

it("shows the chat of Home, then the custodian, and closes", async () => {
  const { host, panel, toggle, context } = await mountShellAssistant();
  toggle(HOME_PANEL_TOGGLE_EVENT);
  await vi.waitFor(() => expect(host.querySelector("openclaw-chat-pane")).not.toBeNull(), 10_000);
  expect(host.querySelector(".assistant-panel--home.assistant-panel--right")).not.toBeNull();
  expect(host.querySelector(".assistant-panel-identity__name")?.textContent).toBe("Molty");
  expect(host.querySelector('[role="separator"]')?.getAttribute("aria-label")).toBe(
    "Resize assistant sidebar",
  );
  expect(context.assistantDock.homeOpen).toBe(true);

  toggle(CUSTODIAN_PANEL_TOGGLE_EVENT);
  await vi.waitFor(() => expect(host.querySelector("openclaw-custodian-surface")).not.toBeNull());
  expect(host.querySelector("openclaw-chat-pane")).toBeNull();
  const tabs = [...host.querySelectorAll<HTMLElement>(".assistant-panel-tab")];
  expect(tabs.map((tab) => [tab.textContent?.trim(), tab.getAttribute("aria-pressed")])).toEqual([
    ["Home", "false"],
    ["Ask OpenClaw", "true"],
  ]);

  const [close] = [...host.querySelectorAll<HTMLElement>(".assistant-panel-icon")].slice(-1);
  close!.click();
  await vi.waitFor(() => expect(host.querySelector("section")!.hidden).toBe(true));
  expect(panel().assistantPanelOpen).toBe(false);
  expect(host.querySelector("openclaw-custodian-surface")).toBeNull();
}, 20_000);
