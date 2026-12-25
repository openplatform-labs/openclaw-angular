import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChatDetailSlotProps } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import type { SidebarSelection } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import type { PanePanelData } from "../../../pages/chat/panels/panel-views";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { mountView } from "../../media/players/testing/player-page";
import { eventually } from "../../media/previews/testing/preview-page";
import { REGISTER_PANEL_HOST } from "../region/panel-host";
import { DetailPanePanel } from "./detail-pane-panel";
import { FILE_EDITOR } from "./file-editor";
import { composerProps } from "./testing/detail-page";
import { stubLayoutObservers } from "./testing/detail-view";
import { scriptedEditors } from "./testing/scripted-editor";

prepareJsdomForCarbon();
beforeEach(stubLayoutObservers);
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(first: SidebarSelection | null) {
  const registerPanelHost = vi.fn(() => () => undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: FILE_EDITOR, useValue: scriptedEditors().provide },
      { provide: APPLICATION_GATEWAY, useValue: createGatewayFixture().gateway },
      { provide: REGISTER_PANEL_HOST, useValue: registerPanelHost },
    ],
  });
  const content = signal(first);
  const presented = signal(true);
  const handleCloseSidebar = vi.fn();
  const host = {
    sessionKey: "main",
    connectionEpoch: 1,
    connected: true,
    client: gatewayClient(async () => null),
    sessions: { state: { result: null } },
    sessionsResult: null,
    canvasPluginSurfaceUrl: null,
    embedSandboxMode: "scripts",
    allowExternalEmbedUrls: false,
    handleCloseSidebar,
  } as unknown as ChatDetailSlotProps["host"]; // SAFETY: the slot reads only these fields.
  const data = {
    detail: { host, chat: composerProps() as unknown as ChatDetailSlotProps["chat"] },
    get detailContent() {
      return content();
    },
    detailPresentation: { owner: new EventTarget(), isPresented: presented },
    detailPresented: { owner: new EventTarget(), isPresented: () => true },
  } as unknown as PanePanelData; // SAFETY: the panel reads only these members.
  const view = mountView(DetailPanePanel, { data });
  return { view, content, presented, host, handleCloseSidebar, registerPanelHost };
}

it("waits, says why there is nothing, and shows the content that arrives", () => {
  const { view, content, registerPanelHost } = open({ kind: "loading" });
  expect(view.element.querySelector("app-panel-loading-skeleton")).not.toBeNull();
  content.set({ kind: "unavailable", message: "It was deleted." });
  TestBed.tick();
  const alert = view.element.querySelector(".review-unavailable");
  expect(alert?.getAttribute("role")).toBe("alert");
  expect(alert?.textContent).toContain("It was deleted.");
  content.set({ kind: "unavailable", message: "Ask an admin.", permission: true });
  TestBed.tick();
  expect(view.element.querySelector(".review-unavailable")?.getAttribute("role")).toBe("status");
  expect(registerPanelHost).not.toHaveBeenCalled();
  content.set({ kind: "markdown", content: "Text" });
  TestBed.tick();
  const panel = view.element.querySelector("openclaw-chat-detail-panel.chat-sidebar");
  expect(registerPanelHost).toHaveBeenCalledExactlyOnceWith(panel);
  // The side panel has the title and the close button.
  expect(view.element.querySelector(".sidebar-header")).toBeNull();
});

it("keeps the view of a tool result while its output grows", async () => {
  const output = (outputText: string): SidebarSelection => ({
    kind: "tool-output",
    card: { id: "tool", name: "exec", completed: true, inputText: "echo hello", outputText },
  });
  const { view, content } = open(output("hello"));
  const text = () => view.element.querySelector(".chat-tool-output__text")?.textContent;
  await eventually(() => expect(text()).toBe("hello"));
  const host = view.element.querySelector("openclaw-chat-tool-output.chat-sidebar");
  const details = view.element.querySelector("details")!;
  details.open = true;
  content.set(output("updated"));
  await eventually(() => expect(text()).toBe("updated"));
  expect(view.element.querySelector("openclaw-chat-tool-output")).toBe(host);
  expect(view.element.querySelector("details")).toBe(details);
  expect(details.open).toBe(true);
});

it.each([
  ["attachment", "workspace"],
  ["markdown", "detail"],
] as const)("closes the panel of %s in the slot %s", (kind, slot) => {
  const { view, handleCloseSidebar } = open(
    kind === "attachment" ? { kind, title: "a.zip" } : { kind, content: "Text" },
  );
  view.element
    .querySelector("openclaw-chat-detail-panel")
    ?.dispatchEvent(new CustomEvent("chat-detail-panel-close", { bubbles: true }));
  expect(handleCloseSidebar).toHaveBeenCalledExactlyOnceWith(slot);
});

it("is removed while the pane is not on screen or has no content", () => {
  const { view, content, presented } = open({ kind: "markdown", content: "Text" });
  const shows = () => view.element.querySelector("app-chat-detail-slot") !== null;
  expect(shows()).toBe(true);
  presented.set(false);
  TestBed.tick();
  expect(shows()).toBe(false);
  presented.set(true);
  content.set(null);
  TestBed.tick();
  expect(shows()).toBe(false);
});
