import { Component, ElementRef, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { isApplePlatform, KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { MCP_APP_OPEN_EVENT } from "@ui/components/mcp-app-launch.ts";
import { WIDGET_PROMPT_EVENT } from "@ui/components/mcp-app-pane-events.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { PaneRegionView } from "../../../chat/contracts";
import { ToastService } from "../../../core/toasts/toast.service";
import { sessionRow } from "../live-events/testing/live-chat-fixture";
import { createPanelsFixture } from "./testing/pane-panels-fixture";

function shortcut(name: keyof typeof KEYBOARD_SHORTCUT_COMBOS) {
  const { key, modifiers } = KEYBOARD_SHORTCUT_COMBOS[name];
  const has = (modifier: string) => (modifiers as readonly string[]).includes(modifier);
  return new KeyboardEvent("keydown", {
    key,
    code: `Key${key.toUpperCase()}`,
    shiftKey: has("shift"),
    altKey: has("alt"),
    metaKey: has("mod") && isApplePlatform(),
    ctrlKey: has("ctrl") || (has("mod") && !isApplePlatform()),
    cancelable: true,
  });
}

describe("which panels a pane offers", () => {
  it("offers a panel only when something can show it", async () => {
    const pane = await createPanelsFixture({ slots: ["subagents"] });
    expect(pane.definition("subagents")).toMatchObject({ available: true });
    expect(pane.definition("subagents")?.view).toBeDefined();
    expect(pane.definition("processes")).toMatchObject({ available: false, view: undefined });
  });

  it("follows the methods and the permissions of the gateway", async () => {
    const pane = await createPanelsFixture({
      slots: ["browser", "desktop"],
      methods: ["desktop.observe"],
    });
    expect(pane.definition("desktop")?.available).toBe(true);
    expect(pane.definition("browser")?.available).toBe(false);
    pane.host.browserPanelAvailable = true;
    expect(pane.definition("browser")).toMatchObject({ available: true });

    pane.chat.disconnect();
    expect(pane.definition("desktop")?.available).toBe(false);
  });

  it("has no toggle for a dock that nothing registered", async () => {
    const host = { terminalAvailable: true, browserPanelAvailable: true };
    const pane = await createPanelsFixture({ slots: ["terminal"] });
    Object.assign(pane.host, host);
    await pane.settle();
    const { onToggleTerminal, onToggleBrowser } = pane.panels.rails().sessionWorkspace;
    expect(onToggleBrowser).toBeUndefined();
    onToggleTerminal?.();
    expect(pane.panels.isSlotShown("terminal")).toBe(true);
    onToggleTerminal?.();
    expect(pane.panels.isSlotShown("terminal")).toBe(false);
  });

  it("lists the panels of plugins", async () => {
    const pane = await createPanelsFixture({ slots: ["plugin"] });
    pane.plugins.publish([{ key: "notes/main", value: { label: "Notes", icon: "plug" } }]);
    expect(pane.definition("plugin:notes/main")).toMatchObject({ label: "Notes", available: true });
    pane.plugins.publish([]);
    expect(pane.definition("plugin:notes/main")).toBeUndefined();
  });

  it("gives a panel the same view for as long as the pane lives", async () => {
    const pane = await createPanelsFixture();
    const view = pane.definition("context")?.view;
    pane.panels.callbacks().openSlot("context");
    expect(pane.definition("context")?.view).toBe(view);
    const data = pane.data();
    expect(data.contextPresented).toMatchObject({ isPresented: expect.any(Function) });
  });
});

describe("panel shortcuts", () => {
  it("opens and closes a panel", async () => {
    const pane = await createPanelsFixture();
    const event = shortcut("workspaceFiles");
    expect(pane.panels.handlePanelShortcut(event)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(pane.panels.isSlotShown("workspace")).toBe(true);
    pane.panels.handlePanelShortcut(shortcut("workspaceFiles"));
    expect(pane.panels.isSlotShown("workspace")).toBe(false);
  });

  it("leaves the key alone when the panel is not there", async () => {
    const pane = await createPanelsFixture({ slots: ["context"] });
    const event = shortcut("workspaceFiles");
    expect(pane.panels.handlePanelShortcut(event)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe("panels that other parts of the pane open", () => {
  it("asks the subagents panel once for one subagent", async () => {
    const pane = await createPanelsFixture();
    pane.panels.showSubagents("agent:main:child");
    const data = pane.data();
    expect(pane.panels.isSlotShown("subagents")).toBe(true);
    expect(data.subagentsShowRequest?.()).toBe("agent:main:child");
    expect(data.subagentsShowRequest).toBeUndefined();
  });

  it("forgets a request for a process when the session changed", async () => {
    const pane = await createPanelsFixture();
    pane.panels.openProcesses()?.("process-1");
    const request = pane.data().processesShowRequest;
    expect(request).toBeDefined();
    pane.host.sessionKey = "agent:main:other";
    expect(request?.()).toBeUndefined();
  });

  it("toggles a background panel", async () => {
    const pane = await createPanelsFixture();
    pane.panels.requestBackgroundPanel("processes", "toggle");
    expect(pane.panels.isSlotShown("processes")).toBe(true);
    pane.panels.requestBackgroundPanel("processes", "toggle");
    expect(pane.panels.isSlotShown("processes")).toBe(false);
  });

  it("delivers waiting events when a panel is ready, and tells that panel", async () => {
    const pane = await createPanelsFixture({ slots: ["browser"] });
    const flush = vi.fn();
    const release = pane.panels.registerPanelToggles({
      pending: signal(new Set(["browser"] as const)),
      flush,
    });
    await pane.settle();
    flush.mockClear();
    pane.panels.sideRegion.panelReady();
    expect(flush).toHaveBeenCalledTimes(1);
    pane.host.browserPanelAvailable = true;
    pane.definition("browser");
    expect(pane.data().browserRefreshOnPresentation).toBe(false);
    release();
    expect(pane.data().browserRefreshOnPresentation).toBe(true);
  });

  it("puts a page of the detail panel into the sheet", async () => {
    const pane = await createPanelsFixture({ mergedChrome: true, paneWidth: 390 });
    pane.host.sidebarContent = { kind: "unavailable", message: "No access" };
    const view = pane.definition("detail")?.view;
    pane
      .data()
      .detail.onOpenMobilePage?.(
        { key: "session-diff-sync", title: "Sync", render: () => view },
        document.body,
      );
    expect(pane.panels.mobileHost()?.destination).toMatchObject({
      slot: "detail",
      page: { title: "Sync", view },
      backTo: { slot: "detail" },
    });
  });
});

describe("the discussion of a session", () => {
  const discussion = { "session.discussion.info": () => ({ state: "available" }) };

  it("offers it once the gateway knows one", async () => {
    const info = vi.fn(discussion["session.discussion.info"]);
    const pane = await createPanelsFixture({
      methods: ["session.discussion.info", "session.discussion.open"],
      handlers: { "session.discussion.info": info },
    });
    expect(pane.panels.resolveSessionDiscussionAction()).toBeNull();
    pane.panels.hydrate();
    pane.panels.hydrate();
    await pane.settle();
    expect(info).toHaveBeenCalledTimes(1);
    expect(pane.panels.resolveSessionDiscussionAction()).toMatchObject({ active: false });

    pane.panels.resolveSessionDiscussionAction()?.onToggle();
    expect(pane.panels.isSlotShown("discussion")).toBe(true);
    expect(pane.panels.resolveSessionDiscussionAction()).toMatchObject({ active: true });
    pane.panels.resolveSessionDiscussionAction()?.onToggle();
    expect(pane.panels.isSlotShown("discussion")).toBe(false);
  });

  it("does not ask a gateway without discussions", async () => {
    const pane = await createPanelsFixture();
    pane.panels.hydrate();
    await pane.settle();
    expect(pane.chat.calls("session.discussion.info")).toHaveLength(0);
  });

  it("asks again after the connection changed", async () => {
    const pane = await createPanelsFixture({
      methods: ["session.discussion.info"],
      handlers: discussion,
    });
    pane.panels.hydrate();
    await pane.settle();
    pane.chat.disconnect();
    expect(pane.panels.resolveSessionDiscussionAction()).toBeNull();
  });
});

describe("the subagents of the session", () => {
  const child = sessionRow({
    key: "agent:main:child",
    sessionId: "child-1",
    spawnedBy: "agent:main:main",
    updatedAt: 2,
  });

  it("loads them for the conversation and drops them with the connection", async () => {
    const pane = await createPanelsFixture({ rows: [sessionRow(), child] });
    pane.panels.refreshSwarmRoster();
    await pane.settle();
    expect(pane.panels.childRoster().subagentParentKey).toBe("agent:main:main");
    expect(pane.panels.childRoster().subagentSessionsHydrated).toBe(true);
    expect(pane.panels.childRoster().subagentSessions.map((row) => row.key)).toContain(child.key);

    pane.present(false);
    expect(pane.panels.childRoster().subagentSessionsHydrated).toBe(false);
  });
});

describe("MCP apps in the pane", () => {
  const launch = (owner: unknown) =>
    ({
      sessionKey: "agent:main:main",
      owner,
      serverName: "parts",
      entrypoint: {
        title: "Parts tray",
        toolName: "tray",
        resourceUri: "ui://parts/tray",
        entrypoint: { type: "thread" },
      },
    }) as never;
  const previews = (pane: Awaited<ReturnType<typeof createPanelsFixture>>) =>
    pane.host.sessionWorkspaceState?.previews.map((preview) => preview.label) ?? [];

  it("opens the app that the route names, once", async () => {
    const pane = await createPanelsFixture();
    pane.inputs.mcpAppLaunch.set(launch(pane.chat.client));
    await pane.settle();
    expect(previews(pane)).toEqual(["Parts tray"]);
    expect(pane.panels.isSlotShown("workspace")).toBe(true);
    pane.panels.callbacks().closeSlot("workspace");
    await pane.settle();
    expect(pane.panels.isSlotShown("workspace")).toBe(false);
  });

  it("answers a request only for its own session and gateway", async () => {
    const pane = await createPanelsFixture();
    const open = (detail: unknown) => {
      const event = new CustomEvent(MCP_APP_OPEN_EVENT, { detail, cancelable: true });
      pane.element.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(open(launch({}))).toBe(false);
    pane.present(false);
    expect(open(launch(pane.chat.client))).toBe(false);
    pane.present(true);
    expect(open(launch(pane.chat.client))).toBe(true);
    expect(previews(pane)).toEqual(["Parts tray"]);
    pane.destroy();
    expect(open(launch(pane.chat.client))).toBe(false);
  });

  it("sends the prompt of a widget", async () => {
    const pane = await createPanelsFixture();
    const send = (text: string) =>
      pane.element.dispatchEvent(new CustomEvent(WIDGET_PROMPT_EVENT, { detail: { text } }));
    send("  Show more ");
    send("   ");
    expect(pane.host.handleSendChat).toHaveBeenCalledExactlyOnceWith("Show more");
  });
});

@Component({ selector: "openclaw-toast-host", template: "" })
class ToastHost {
  constructor() {
    inject(ToastService).connectHost(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }
}

@Component({ selector: "test-shell", imports: [ToastHost], template: "<openclaw-toast-host />" })
class Shell {}

describe("browser annotations", () => {
  // SAFETY: only the id and the annotation decide here.
  const attachment = (id: string, modelContext?: string) =>
    ({
      id,
      ...(modelContext && { browserAnnotation: { modelContext } }),
    }) as unknown as ChatAttachment;
  const [file, annotation] = [attachment("file-1"), attachment("annotation-1", "button")];

  async function annotatedPane() {
    const pane = await createPanelsFixture();
    // jsdom has no popover API.
    Object.assign(HTMLElement.prototype, { showPopover: vi.fn(), hidePopover: vi.fn() });
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
      Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
    });
    const host = TestBed.createComponent(Shell);
    document.body.append(host.nativeElement);
    const toasts = TestBed.inject(ToastService);
    pane.attachments.set([annotation, file]);
    pane.panels.removeBrowserAnnotation(annotation);
    await pane.settle();
    return { ...pane, undo: () => toasts.entries()[0]?.options.onAction?.() };
  }

  it("are removed, and the composer gets the focus", async () => {
    const pane = await annotatedPane();
    expect(pane.attachments()).toEqual([file]);
    expect(pane.focusComposer).toHaveBeenCalled();
  });

  it("come back to their place with an undo", async () => {
    const pane = await annotatedPane();
    const button = document.createElement("button");
    pane.element.append(button);
    pane.panels.registerBrowserAnnotationFocus(annotation.id, button);
    pane.undo();
    await pane.settle();
    expect(pane.attachments()).toEqual([annotation, file]);
    expect(document.activeElement).toBe(button);
  });

  it("do not come back in another session", async () => {
    const pane = await annotatedPane();
    pane.host.sessionKey = "agent:main:other";
    pane.undo();
    expect(pane.attachments()).toEqual([file]);
  });

  it("are the only attachments that this removes", async () => {
    const pane = await createPanelsFixture();
    pane.attachments.set([file]);
    pane.panels.removeBrowserAnnotation(file);
    expect(pane.setAttachments).not.toHaveBeenCalled();
  });
});

describe("side chats", () => {
  it("start in a pane beside this one, one at a time", async () => {
    const split = vi.fn(() => false);
    const pane = await createPanelsFixture({ inputs: { onPaneSessionChange: split } });
    const first = pane.panels.openSessionCompanion("");
    expect(await pane.panels.openSessionCompanion("")).toBe(false);
    // The page refused the pane, so nothing stays behind.
    expect(await first).toBe(false);
    expect(split).toHaveBeenCalledExactlyOnceWith(
      "pane",
      expect.stringMatching(/^agent:main:dashboard:/),
      expect.objectContaining({ splitRight: expect.anything() }),
    );
  });

  it("need a page that can show another pane", async () => {
    const pane = await createPanelsFixture();
    expect(await pane.panels.openSessionCompanion("Why?")).toBe(false);
    expect(pane.chat.calls("sessions.create")).toHaveLength(0);
  });

  it("do not start for a session that the reader left meanwhile", async () => {
    const split = vi.fn(() => true);
    const pane = await createPanelsFixture({ inputs: { onPaneSessionChange: split } });
    const opening = pane.panels.openSessionCompanion("Why?");
    pane.host.sessionKey = "agent:main:other";
    expect(await opening).toBe(false);
    expect(split).not.toHaveBeenCalled();
  });
});

describe("what the view of the side region needs", () => {
  it("follows the size, the session and the name of the assistant", async () => {
    const pane = await createPanelsFixture();
    const { sideRegion } = pane.panels;
    expect(sideRegion.narrow()).toBe(false);
    expect(sideRegion.presentation()).toBe("desktop");
    expect(sideRegion.panelIdPrefix()).toBe("chat-panel-pane-1");
    expect(sideRegion.conversationTab().label).toBe("Claw");

    pane.paneWidth.set(500);
    pane.inputs.compact.set(true);
    expect(sideRegion.narrow()).toBe(true);
    expect(sideRegion.presentation()).toBeUndefined();
  });

  it("says which panel is presented", async () => {
    const pane = await createPanelsFixture();
    const { contextPresented } = pane.data();
    expect(contextPresented.isPresented()).toBe(false);
    pane.panels.callbacks().openSlot("context");
    expect(contextPresented.isPresented()).toBe(true);
    pane.visuallyPresented.set(false);
    expect(contextPresented.isPresented()).toBe(false);
  });

  it("goes back to the conversation to show a message of an attachment", async () => {
    const pane = await createPanelsFixture({ mergedChrome: true, paneWidth: 390 });
    const open = vi.fn();
    pane.openMessage.set(open);
    pane.panels.navigateMobileHost({ area: "panels", slot: "workspace" });
    pane.data().workspaceAttachmentSource?.()?.showMessage?.("message-1");
    expect(open).toHaveBeenCalledExactlyOnceWith("message-1");
    expect(pane.panels.mobileHost()?.open).toBe(false);
  });

  it("keeps the panels of the sheet apart from an expanded panel of a wide pane", async () => {
    const pane = await createPanelsFixture();
    pane.panels.callbacks().openSlot("context");
    pane.panels.callbacks().togglePanelExpanded();
    const { expanded } = pane.host.sidebarLayout;
    expect(expanded).toBe(true);
    pane.mergedChrome.set(true);
    pane.panels.callbacks().newTab?.open();
    expect(pane.host.sidebarLayout.expanded).toBe(expanded);
    expect(pane.panels.mobileHost()).toMatchObject({ open: true });
    const context = pane.panels
      .savedLayout()
      .columns[0]?.panels.find((panel) => panel.slot === "context");
    pane.panels.callbacks().activatePanel(context?.id ?? "");
    expect(pane.panels.mobileHost()?.destination).toMatchObject({ slot: "context" });
  });
});

describe("registrations", () => {
  it("forget only what they registered", async () => {
    const pane = await createPanelsFixture();
    const region = (name: string) => {
      const element = document.createElement("div");
      element.id = name;
      // SAFETY: only the element is read here.
      return { element } as unknown as PaneRegionView;
    };
    const [first, second] = [region("first"), region("second")];
    const releaseFirst = pane.panels.registerRegion(first);
    const releaseSecond = pane.panels.registerRegion(second);
    releaseFirst();
    expect(pane.panels.region()).toBe(second);
    releaseSecond();
    expect(pane.panels.region()).toBeNull();
  });
});
