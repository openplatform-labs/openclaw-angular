import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { compileTranscriptSearch } from "@ui/pages/chat/chat-transcript-query.ts";
import { registerChatSearchTextBlock } from "@ui/pages/chat/components/chat-search-highlight.ts";
import {
  getTranscriptState,
  resetThreadPresentation,
} from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { WIDGET_COMMENT_INTENT } from "@ui/pages/chat/components/widget-comment-intent.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  simulateTranscriptLayout,
  type TranscriptLayoutSimulation,
} from "../engine/testing/transcript-layout";
import type { TranscriptProps } from "../engine/transcript-props";
import { registerChatSelectionToolbar, type SelectionToolbarRequest } from "./selection-toolbar";
import { mountThreadPane, threadViews } from "./testing/thread-pane";
import { registerThreadMenuView, type ThreadMenuRequest } from "./thread-menu";
import { createTranscriptSurface, type TranscriptSurfaceOptions } from "./transcript-surface";

let page: TranscriptLayoutSimulation;
beforeEach(() => {
  page = simulateTranscriptLayout();
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: [threadViews] });
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  page.restore();
  resetThreadPresentation();
  resetChatThreadState();
});

async function mount(
  props: Partial<TranscriptProps> = {},
  options: Partial<TranscriptSurfaceOptions> = {},
) {
  const pane = mountThreadPane({ props });
  const surface = createTranscriptSurface({
    transcript: pane.transcript,
    view: pane.view,
    props: pane.props,
    injector: pane.injector,
    ...options,
  });
  const release = surface.connect(pane.scroller);
  await page.settle();
  const message = pane.bubble("answer 2")!;
  const addLink = (attributes: Record<string, string>) => {
    const link = document.createElement("a");
    link.textContent = "link";
    for (const [name, value] of Object.entries(attributes)) {
      link.setAttribute(name, value);
    }
    message.append(link);
    return link;
  };
  return { ...pane, surface, release, addLink };
}

const click = (target: Element, init: MouseEventInit = {}) => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};
const press = (target: Element, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};
const select = (node: Node, start: number, end: number) =>
  document.getSelection()!.setBaseAndExtent(node, start, node, end);

describe("links in the transcript", () => {
  it("opens a file with its line, by pointer and by key", async () => {
    const onOpenWorkspaceFile = vi.fn();
    const { addLink } = await mount({ onOpenWorkspaceFile });
    const link = addLink({ "data-file-path": "src/a.ts", "data-file-line": "4" });
    click(link);
    expect(press(link, "Enter").defaultPrevented).toBe(true);
    press(link, "a");
    expect(onOpenWorkspaceFile.mock.calls).toEqual([
      [{ path: "src/a.ts", line: 4, messageEntryId: "entry-2" }],
      [{ path: "src/a.ts", line: 4, messageEntryId: "entry-2" }],
    ]);
  });

  it("opens a session in the app, but leaves a click for a new tab to the browser", async () => {
    const onOpenSessionLink = vi.fn();
    const { addLink } = await mount({ onOpenSessionLink });
    const link = addLink({ "data-session-key": "agent:ops:main" });
    expect(click(link, { metaKey: true }).defaultPrevented).toBe(false);
    expect(onOpenSessionLink).not.toHaveBeenCalled();
    expect(click(link).defaultPrevented).toBe(true);
    expect(press(link, " ").defaultPrevented).toBe(true);
    expect(onOpenSessionLink.mock.calls).toEqual([
      [{ sessionKey: "agent:ops:main", agentId: "ops" }],
      [{ sessionKey: "agent:ops:main", agentId: "ops" }],
    ]);
  });

  it("asks the owner of managed files first", async () => {
    const onOpenManagedArtifact = vi.fn((href: string) => href.endsWith("/report"));
    const onOpenWorkspaceFile = vi.fn();
    const { addLink } = await mount({ onOpenManagedArtifact, onOpenWorkspaceFile });
    const managed = addLink({ href: "/files/report", "data-file-path": "report" });
    expect(click(managed).defaultPrevented).toBe(true);
    expect(press(managed, "Enter").defaultPrevented).toBe(true);
    expect(onOpenWorkspaceFile).not.toHaveBeenCalled();

    press(managed, "Enter", { shiftKey: true });
    expect(onOpenWorkspaceFile).toHaveBeenCalledOnce();
    onOpenManagedArtifact.mockClear();
    click(addLink({ href: "#report", download: "" }));
    expect(onOpenManagedArtifact).not.toHaveBeenCalled();
    click(addLink({ href: "#other", "data-file-path": "other" }));
    expect(onOpenWorkspaceFile).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "other", line: null }),
    );
  });

  it("goes to cron runs and plugin pages without a page load", async () => {
    const onNavigate = vi.fn();
    const { addLink } = await mount({ onNavigate });
    const cron = addLink({ href: "/cron?job=1", "data-cron-run-link": "" });
    expect(click(cron).defaultPrevented).toBe(true);
    expect(press(cron, "Enter").defaultPrevented).toBe(true);
    const plugin = addLink({ href: "/plugin?plugin=weather#today" });
    expect(click(plugin).defaultPrevented).toBe(true);
    expect(onNavigate.mock.calls).toEqual([
      ["cron", { search: "?job=1" }],
      ["cron", { search: "?job=1" }],
      ["plugin", { pathname: "/plugin", search: "?plugin=weather", hash: "#today" }],
    ]);
    onNavigate.mockClear();
    const other = addLink({ href: "https://example.com/plugin?plugin=weather", target: "_blank" });
    expect(click(other).defaultPrevented).toBe(false);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("reports template links until the transcript is hidden", async () => {
    const onTemplateReference = vi.fn();
    const gatewayClient = { connected: true } as unknown as GatewayBrowserClient;
    const applicationContext = {
      sessions: { presentation: {} },
    } as unknown as ApplicationContext;
    const { addLink, patch, view } = await mount(
      { gatewayClient, applicationContext },
      { onTemplateReference },
    );
    onTemplateReference.mockClear();
    const anchor = addLink({ class: "markdown-template-link", href: "#template" });
    anchor.dispatchEvent(new Event("pointerover", { bubbles: true }));
    anchor.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(click(anchor).defaultPrevented).toBe(true);
    expect(onTemplateReference.mock.calls.map(([intent]) => intent.type)).toEqual([
      "pointerover",
      "focusin",
      "click",
    ]);
    expect(onTemplateReference).toHaveBeenLastCalledWith(
      expect.objectContaining({ anchor, client: gatewayClient, sessionKey: "agent:main:main" }),
    );
    patch({ transcriptVisible: false });
    await page.settle();
    expect(view.presented()).toBe(false);
    expect(onTemplateReference).toHaveBeenLastCalledWith(null);
  });
});

describe("messages in the transcript", () => {
  it("offers the actions of a message and closes them on Escape", async () => {
    const menus: ThreadMenuRequest[] = [];
    const disposed = vi.fn();
    const unregister = registerThreadMenuView((request) => {
      menus.push(request);
      const element = document.createElement("div");
      request.parent.append(element);
      return {
        element,
        dispose: () => {
          element.remove();
          disposed();
        },
      };
    });
    const onSetReply = vi.fn();
    const onFocusComposer = vi.fn();
    const { bubble } = await mount({ onSetReply, onFocusComposer });
    const replyTarget = { id: "entry-2" };
    const message = Object.assign(bubble("answer 2")!, {
      messageActions: { replyTarget, copyMarkdown: "answer 2" },
    });
    const open = () => {
      const event = new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 10,
        clientY: 20,
      });
      message.dispatchEvent(event);
      return event;
    };
    expect(open().defaultPrevented).toBe(true);
    expect(menus[0]).toMatchObject({ x: 10, y: 20, parent: document.body });
    expect(menus[0]!.actions).toHaveLength(2);
    press(document.body, "Escape");
    expect(disposed).toHaveBeenCalledOnce();
    expect(onFocusComposer).toHaveBeenCalledOnce();

    open();
    menus[1]!.actions[0]!.onClick(new Event("click"));
    expect(onSetReply).toHaveBeenCalledWith(replyTarget);
    expect(disposed).toHaveBeenCalledTimes(2);
    unregister();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failed = vi.fn((event: ErrorEvent) => event.preventDefault());
    window.addEventListener("error", failed, { once: true });
    open();
    expect(failed.mock.calls[0]?.[0].message).toContain("not registered");
  });

  it("offers what can be done with selected text", async () => {
    let toolbar: SelectionToolbarRequest | undefined;
    const unregister = registerChatSelectionToolbar((request) => {
      toolbar = request;
      const element = document.createElement("div");
      element.className = "toolbar";
      request.container.append(element);
      return { element, dispose: () => element.remove() };
    });
    const onAddToChat = vi.fn();
    const { bubble, scroller } = await mount({
      onAddToChat,
      onCompanionSelection: vi.fn(),
      onNewSessionSelection: vi.fn(),
    });
    const message = bubble("answer 4")!;
    const text = message.firstChild!;
    const start = text.textContent!.indexOf("answer");
    select(text, start, start + 6);
    scroller.dispatchEvent(new PointerEvent("pointerup", { button: 0, bubbles: true }));
    expect(toolbar).toBeUndefined();
    await page.frame();
    await vi.dynamicImportSettled();
    expect(toolbar?.actions.map(({ id }) => id)).toEqual([
      "add-to-chat",
      "ask-side-chat",
      "ask-new-session",
    ]);
    toolbar!.actions[0]!.run();
    expect(onAddToChat).toHaveBeenCalledWith(
      {
        text: "answer",
        start,
        end: start + 6,
        messageId: message.dataset["messageId"],
        entryId: "entry-4",
      },
      expect.any(DOMRect),
    );
    expect(document.querySelector(".toolbar")).toBeNull();
    expect(document.getSelection()!.isCollapsed).toBe(true);
    unregister();
  });

  it("keeps the selection of a double click inside its message", async () => {
    const { bubble } = await mount();
    const first = bubble("answer 2")!;
    const next = bubble("question 3")!;
    first.dispatchEvent(new MouseEvent("mousedown", { button: 0, detail: 2, bubbles: true }));
    document.getSelection()!.setBaseAndExtent(first.firstChild!, 0, next.firstChild!, 3);
    window.dispatchEvent(new MouseEvent("mouseup"));
    expect(document.getSelection()!.toString().trim()).toBe("answer 2");
  });

  it("takes comments of a widget while it is on screen", async () => {
    const onAddToChat = vi.fn();
    const { bubble, patch } = await mount({ onAddToChat });
    const intent = () => {
      const detail = { text: "Make it blue", anchor: new DOMRect(1, 2, 3, 4) };
      const event = new CustomEvent(WIDGET_COMMENT_INTENT, {
        detail,
        bubbles: true,
        cancelable: true,
      });
      bubble("answer 2")!.dispatchEvent(event);
      return event;
    };
    const event = intent();
    expect(event.defaultPrevented).toBe(true);
    expect(onAddToChat).toHaveBeenCalledExactlyOnceWith(
      { text: "Make it blue", start: 0, end: 12 },
      event.detail.anchor,
      event.detail,
    );
    patch({ transcriptVisible: false });
    await page.settle();
    expect(intent().defaultPrevented).toBe(false);
    expect(onAddToChat).toHaveBeenCalledOnce();
  });
});

describe("transcript surface", () => {
  it("tells the history when the reader moves towards older messages", async () => {
    const intent = vi.fn();
    const pane = mountThreadPane();
    const history = { ...historyStub, intent };
    const surface = createTranscriptSurface({
      transcript: { ...pane.transcript, history },
      view: pane.view,
      props: pane.props,
      injector: pane.injector,
    });
    surface.connect(pane.scroller);
    await page.settle();
    pane.scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -10 }));
    press(pane.scroller, "PageUp");
    for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"]) {
      pane.scroller.dispatchEvent(new TouchEvent(type, { touches: [], changedTouches: [] }));
    }
    expect(intent.mock.calls.map(([event]) => event.type)).toEqual([
      "wheel",
      "keydown",
      "touchstart",
      "touchmove",
      "touchend",
      "touchcancel",
    ]);
  });

  it("highlights the matches of a search on screen", async () => {
    const highlights = new Map<string, Set<Range>>();
    vi.stubGlobal("CSS", { ...CSS, highlights });
    vi.stubGlobal("Highlight", Set);
    Object.defineProperty(document, "fonts", { configurable: true, value: new EventTarget() });
    const { bubble, paneId } = await mount();
    const { search } = getTranscriptState(paneId);
    search.toggle();
    search.setQuery(compileTranscriptSearch("answer 4"));
    await page.settle();
    const text = bubble("answer 4")!;
    text.classList.add("chat-text");
    const stop = registerChatSearchTextBlock(text);
    await page.settle();
    const ranges = [...highlights.values()].flatMap((set) => [...set]);
    expect(ranges.map(String)).toEqual(["answer 4"]);
    search.close();
    await page.settle();
    expect(highlights.size).toBe(0);
    stop();
    Reflect.deleteProperty(document, "fonts");
  });

  it("loads link previews while the messages are shown and the gateway is connected", async () => {
    const connected = signal(false);
    const loader = { update: vi.fn(), disconnect: vi.fn() };
    const { scroller, patch, fixture } = await mount(
      {
        get gatewayClient() {
          return { connected: connected() } as unknown as GatewayBrowserClient;
        },
      },
      { createLinkPreviews: () => loader },
    );
    expect(loader.update).toHaveBeenLastCalledWith(scroller, "agent:main:main", true, false);
    connected.set(true);
    await page.settle();
    expect(loader.update).toHaveBeenLastCalledWith(scroller, "agent:main:main", true, true);
    patch({ transcriptVisible: false });
    await page.settle();
    expect(loader.update).toHaveBeenLastCalledWith(scroller, "agent:main:main", false, true);
    fixture.destroy();
    expect(loader.disconnect).toHaveBeenCalled();
  });

  it("does nothing more after it was released or destroyed", async () => {
    const onOpenWorkspaceFile = vi.fn();
    const { addLink, release, surface, scroller, paneId, fixture } = await mount({
      onOpenWorkspaceFile,
    });
    const link = addLink({ "data-file-path": "a.ts" });
    expect(getTranscriptState(paneId).threadElement).toBe(scroller);
    release();
    await page.settle();
    click(link);
    expect(onOpenWorkspaceFile).not.toHaveBeenCalled();
    expect(getTranscriptState(paneId).threadElement).toBeUndefined();

    surface.connect(scroller);
    await page.settle();
    click(link);
    expect(onOpenWorkspaceFile).toHaveBeenCalledOnce();
    fixture.destroy();
    scroller.append(link);
    click(link);
    surface.connect(scroller);
    click(link);
    expect(onOpenWorkspaceFile).toHaveBeenCalledOnce();
    expect(getTranscriptState(paneId).threadElement).toBeUndefined();
  });
});

const historyStub = {
  evaluate: () => false,
  rendered: () => undefined,
  scrolled: () => undefined,
  allowViewportFill: () => undefined,
  reset: () => undefined,
};
