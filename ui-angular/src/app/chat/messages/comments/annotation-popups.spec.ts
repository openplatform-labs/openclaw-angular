import { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  handleChatSelectionPointerUp,
  removeChatSelectionPopup,
  showChatAnnotationEditor,
  type ChatAnnotationEditorOptions,
} from "../../transcript/view/selection-popup";
import { openChatAnnotationEditor } from "./annotation-editor";
import { registerChatCommentViews } from "./register-comment-views";

/**
 * Port of ui/src/pages/chat/components/chat-selection-popup.test.ts and chat-annotation-lazy.test.ts,
 * with the parts of chat-annotations.browser.test.tsx that need no layout.
 */
let unregister: () => void;
beforeEach(() => {
  unregister = registerChatCommentViews(TestBed.inject(EnvironmentInjector));
});
afterEach(() => unregister());

beforeAll(() => {
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => new DOMRect(100, 100, 100, 20),
  });
});
afterAll(() => {
  delete (Range.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
});

function selection(text: string, end?: number) {
  const thread = document.body.appendChild(document.createElement("div"));
  thread.className = "chat-thread";
  thread.innerHTML =
    '<div class="chat-bubble" data-message-id="assistant-1" data-entry-id="entry-1"><div class="chat-text"></div></div>';
  const body = thread.querySelector(".chat-text")!;
  body.textContent = text;
  if (end !== undefined) {
    selectRange(body.firstChild as Text, 0, end);
  }
  return thread;
}

function selectRange(node: Text, start: number, end: number) {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const selected = window.getSelection();
  selected?.removeAllRanges();
  selected?.addRange(range);
}

async function pointerUp(
  thread: HTMLElement,
  options: Partial<Parameters<typeof handleChatSelectionPointerUp>[1]> = {},
  settle = true,
) {
  handleChatSelectionPointerUp({ currentTarget: thread } as unknown as PointerEvent, {
    paneId: "pane-a",
    onAskSideChat: onAskSideChatSpy,
    onAskNewSession: onAskNewSessionSpy,
    ...options,
  });
  if (settle) {
    vi.runAllTimers();
    await vi.dynamicImportSettled();
  }
}

const popup = () => document.querySelector(".chat-selection-popup");
const dialog = () => document.querySelector("[role=dialog]");
function scrollTranscript() {
  const transcript = document.body.appendChild(document.createElement("div"));
  transcript.className = "chat-transcript";
  transcript.dispatchEvent(new Event("scroll", { bubbles: false }));
}
function key(
  input: EventTarget,
  value: string,
  options: KeyboardEventInit = {},
  timeStamp?: number,
) {
  const event = new KeyboardEvent("keydown", { key: value, bubbles: true, ...options });
  if (timeStamp !== undefined) {
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
  }
  input.dispatchEvent(event);
  return event;
}

const onAskSideChatSpy = vi.fn();
const onAskNewSessionSpy = vi.fn();

afterEach(() => {
  removeChatSelectionPopup();
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = "";
  onAskSideChatSpy.mockReset();
  onAskNewSessionSpy.mockReset();
  vi.useRealTimers();
});

describe("chat selection popup", () => {
  beforeEach(() => vi.useFakeTimers());

  it("ignores outside, cross-message, and collapsed selections", async () => {
    const thread = selection("bubble text");
    const outside = document.createElement("p");
    outside.textContent = "outside text";
    document.body.appendChild(outside);
    selectRange(outside.firstChild as Text, 0, 7);
    await pointerUp(thread);
    expect(popup()).toBeNull();
    window.getSelection()?.removeAllRanges();
    await pointerUp(thread);
    expect(popup()).toBeNull();
    const sibling = thread.appendChild(document.createElement("div"));
    sibling.className = "chat-bubble";
    sibling.textContent = "Second message";
    selectRange(thread.querySelector(".chat-text")!.firstChild as Text, 0, 6);
    await pointerUp(thread);
    expect(popup()).not.toBeNull();
    window.getSelection()!.getRangeAt(0).setEnd(sibling.firstChild!, 6);
    document.dispatchEvent(new Event("selectionchange"));
    expect(popup()).toBeNull();
    await pointerUp(thread);
    expect(popup()).toBeNull();
  });

  it("keeps only the latest pending selection popup", async () => {
    const thread = selection("replacement selection", 11);
    const firstAskSideChat = vi.fn();
    const secondAskSideChat = vi.fn();
    void pointerUp(thread, { onAskSideChat: firstAskSideChat }, false);
    void pointerUp(thread, { onAskSideChat: secondAskSideChat }, false);
    vi.advanceTimersToNextTimer();
    await vi.dynamicImportSettled();
    expect(popup()?.getAttribute("aria-label")).toBe("Selection actions");
    (document.body.querySelector(".chat-selection-popup button") as HTMLButtonElement).click();
    expect(firstAskSideChat).not.toHaveBeenCalled();
    expect(secondAskSideChat).toHaveBeenCalledWith(
      { text: "replacement", start: 0, end: 11, messageId: "assistant-1", entryId: "entry-1" },
      expect.objectContaining({ top: 100, left: 100 }),
    );
    expect(window.getSelection()?.isCollapsed).toBe(true);
    expect(popup()).toBeNull();
  });

  it("adds the current passage and its offsets after the toolbar opens", async () => {
    const thread = selection("Review the deployment checklist.", 6);
    const onAddToChat = vi.fn();
    await pointerUp(thread, { onAddToChat });
    selectRange(thread.querySelector(".chat-text")!.firstChild as Text, 0, 21);
    document.dispatchEvent(new Event("selectionchange"));
    const [addToChat] = popup()!.querySelectorAll("button");
    expect(addToChat!.textContent.trim()).toBe("Add to chat");
    addToChat!.click();
    expect(onAddToChat.mock.lastCall?.[0]).toMatchObject({
      text: "Review the deployment",
      start: 0,
      end: 21,
    });
  });

  it("passes the selected range to Home without starting a side chat", async () => {
    const thread = selection("send to home agent", 12);
    const onAddToHomeAgent = vi.fn();
    const onAddToChat = vi.fn();
    await pointerUp(thread, { onAddToChat, onAddToHomeAgent });
    const buttons = [...popup()!.querySelectorAll("button")];
    expect(buttons.map((button) => button.textContent.trim())).toEqual([
      "Add to chat",
      "Add to Home agent",
      "Ask in side chat",
      "New session",
    ]);
    buttons[1]!.click();
    expect(onAddToHomeAgent).toHaveBeenCalledWith(
      { text: "send to home", start: 0, end: 12, messageId: "assistant-1", entryId: "entry-1" },
      expect.objectContaining({ top: 100, left: 100 }),
    );
    expect(onAskSideChatSpy).not.toHaveBeenCalled();
    expect(onAddToChat).not.toHaveBeenCalled();
    expect(popup()).toBeNull();
    expect(window.getSelection()?.isCollapsed).toBe(true);
  });

  it("routes New session to the new-session launcher", async () => {
    const thread = selection("route this passage", 5);
    await pointerUp(thread);
    const buttons = [...popup()!.querySelectorAll("button")];
    expect(buttons.map((button) => button.textContent.trim())).toEqual([
      "Ask in side chat",
      "New session",
    ]);
    buttons[1]!.click();
    expect(onAskNewSessionSpy).toHaveBeenCalledWith({
      text: "route",
      start: 0,
      end: 5,
      messageId: "assistant-1",
      entryId: "entry-1",
    });
    expect(onAskSideChatSpy).not.toHaveBeenCalled();
    expect(popup()).toBeNull();
    expect(window.getSelection()?.isCollapsed).toBe(true);
  });

  it.each(["scroll", "collapse", "whitespace"])("dismisses the toolbar on %s", async (action) => {
    const thread = selection("dismiss me later", 7);
    await pointerUp(thread);
    expect(popup()).not.toBeNull();
    if (action === "scroll") {
      scrollTranscript();
    } else {
      if (action === "whitespace") {
        selectRange(thread.querySelector(".chat-text")!.firstChild as Text, 7, 8);
      } else {
        window.getSelection()?.removeAllRanges();
      }
      document.dispatchEvent(new Event("selectionchange"));
    }
    expect(popup()).toBeNull();
  });

  it.each([
    ["pending", "pane-a", false],
    ["pending", "pane-b", true],
    ["mounted", "pane-b", true],
  ] as const)("retiring %s selection owner %s leaves popup=%s", async (phase, pane, retained) => {
    const thread = selection("Keep this selection", 4);
    void pointerUp(thread, { onAskSideChat: onAskSideChatSpy }, false);
    if (phase === "mounted") {
      vi.runAllTimers();
      await vi.dynamicImportSettled();
    }
    removeChatSelectionPopup(pane);
    vi.runAllTimers();
    await vi.dynamicImportSettled();
    expect(popup() !== null).toBe(retained);
    removeChatSelectionPopup("pane-a");
    expect(popup()).toBeNull();
  });
});

describe("chat annotation editor", () => {
  function editor(options: Partial<ChatAnnotationEditorOptions>) {
    const callbacks = { onSave: vi.fn(), onCancel: vi.fn() };
    openChatAnnotationEditor(
      {
        paneId: "pane-a",
        anchorRect: new DOMRect(100, 100, 100, 20),
        comment: "",
        ...callbacks,
        ...options,
      },
      TestBed.inject(EnvironmentInjector),
    );
    return { input: document.querySelector("textarea")!, ...callbacks };
  }

  it.each([
    [{}, "keyup"],
    [{ ctrlKey: true }, "blur"],
    [{ metaKey: true }, "timeout"],
  ] as const)("ignores Safari composition Enter (%j, %s)", (modifiers, release) => {
    const { input, onSave } = editor({ comment: "日本語" });
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    const end = new CompositionEvent("compositionend", { bubbles: true, data: "日本語" });
    input.dispatchEvent(end);
    for (const offset of [1, 100]) {
      if (offset === 100 && release !== "timeout") {
        input.dispatchEvent(
          release === "blur"
            ? new FocusEvent("blur")
            : new KeyboardEvent("keyup", { key: "Enter", bubbles: true }),
        );
      }
      const enter = key(
        input,
        "Enter",
        { keyCode: 13, cancelable: true, ...modifiers },
        end.timeStamp + (release === "timeout" ? offset : 1),
      );
      expect(enter.defaultPrevented).toBe(offset === 100);
      expect(onSave).toHaveBeenCalledTimes(offset === 100 ? 1 : 0);
      expect(dialog() !== null).toBe(offset !== 100);
    }
    expect(onSave).toHaveBeenCalledWith("日本語");
  });

  it.each(["legacy IME Escape", "layout scroll", "viewport resize"])(
    "preserves unsaved comments on %s",
    (action) => {
      const ime = action === "legacy IME Escape";
      const { input, onSave, onCancel } = editor({ expanded: ime });
      const text = ime ? "変換中のコメント" : "Short layout control.";
      input.value = text;
      if (ime) {
        expect(key(input, "Escape", { cancelable: true, keyCode: 229 }).defaultPrevented).toBe(
          false,
        );
      } else {
        input.dispatchEvent(new Event("input", { bubbles: true }));
        if (action === "layout scroll") {
          scrollTranscript();
        } else {
          window.dispatchEvent(new Event("resize"));
        }
        expect(document.activeElement).toBe(input);
      }
      expect(dialog()).not.toBeNull();
      expect(input.value).toBe(text);
      expect(onSave).not.toHaveBeenCalled();
      expect(onCancel).not.toHaveBeenCalled();
      if (ime) {
        key(input, "Escape");
        expect(dialog()).toBeNull();
        expect(onCancel).toHaveBeenCalledOnce();
      }
    },
  );

  it("keeps rejected saves editable and retires a stale owner", () => {
    const controller = new AbortController();
    const onSave = vi.fn(() => false);
    const { input } = editor({ readSignal: controller.signal, onSave });
    key(input, "Enter");
    expect(dialog()).not.toBeNull();
    controller.abort();
    expect(dialog()).toBeNull();
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("deletes only through the explicit Delete control", () => {
    const onDelete = vi.fn();
    const { onSave } = editor({ expanded: true, onDelete });
    document.querySelector<HTMLButtonElement>(".chat-annotation-editor__delete")!.click();
    expect(onDelete).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it.each([
    ["transcript scroll", { comment: "Saved comment", expanded: true }, scrollTranscript],
    [
      "an outside interaction",
      {},
      () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })),
    ],
    ["Escape", {}, () => key(document, "Escape")],
    ["its owner retiring the pane", {}, () => removeChatSelectionPopup("pane-a")],
  ] as const)("still dismisses an untouched editor through %s", (_name, options, dismiss) => {
    editor(options);
    dismiss();
    expect(dialog()).toBeNull();
  });

  const control = (name: string) =>
    [...document.querySelectorAll<HTMLButtonElement>(".chat-annotation-editor button")].find(
      (button) => (button.getAttribute("aria-label") ?? button.textContent.trim()) === name,
    )!;
  const type = (input: HTMLTextAreaElement, text: string) => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    TestBed.tick();
  };

  it("has a name, its text and the focus behind the text", () => {
    const { input } = editor({ comment: "Check this" });
    expect(dialog()?.getAttribute("aria-label")).toBe("Comment");
    expect(input.value).toBe("Check this");
    expect(input.placeholder).toBe("Add an optional comment…");
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([10, 10]);
  });

  it.each(["Cancel", "Delete comment"])("activates %s without saving edits", (name) => {
    const onDelete = vi.fn();
    const { input, onSave, onCancel } = editor({ expanded: true, onDelete });
    type(input, "Unsaved replacement");
    control(name).click();
    expect(onSave).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(name === "Cancel" ? 1 : 0);
    expect(onDelete).toHaveBeenCalledTimes(name === "Cancel" ? 0 : 1);
    expect(dialog()).toBeNull();
  });

  it("keeps Shift+Enter for a new line", () => {
    const { input, onSave } = editor({ comment: "First" });
    expect(key(input, "Enter", { shiftKey: true, cancelable: true }).defaultPrevented).toBe(false);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("names what it does in a side chat, with a text and without", () => {
    const { input } = editor({ sideChat: true });
    const confirm = () => document.querySelector(".chat-annotation-editor__confirm")!;
    expect(confirm().getAttribute("aria-label")).toBe("Show side chat");
    type(input, "Why?");
    expect(confirm().getAttribute("aria-label")).toBe("Send message");
    type(input, "  ");
    expect(confirm().getAttribute("aria-label")).toBe("Show side chat");
  });

  it("is locked while a save runs, and stays open with the text when it fails", async () => {
    let answer = Promise.withResolvers<boolean>();
    const onSave = vi.fn(() => answer.promise);
    const { input } = editor({ expanded: true, onSave });
    type(input, "A question");
    control("Save").click();
    TestBed.tick();
    expect(input.readOnly).toBe(true);
    expect(control("Save").getAttribute("aria-busy")).toBe("true");
    key(input, "Enter");
    control("Save").click();
    expect(onSave).toHaveBeenCalledExactlyOnceWith("A question");
    answer.resolve(false);
    await vi.waitFor(() => {
      TestBed.tick();
      expect(input.readOnly).toBe(false);
    });
    expect(dialog()).not.toBeNull();
    expect(input.value).toBe("A question");

    answer = Promise.withResolvers<boolean>();
    control("Save").click();
    answer.resolve(true);
    await vi.waitFor(() => expect(dialog()).toBeNull());
  });

  it("keeps the focus inside with Tab", () => {
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
      new DOMRect(0, 0, 10, 10),
    ] as unknown as DOMRectList);
    const { input } = editor({ expanded: true });
    expect(key(input, "Tab", { shiftKey: true, cancelable: true }).defaultPrevented).toBe(true);
    const save = control("Save");
    expect(document.activeElement).toBe(save);
    expect(key(save, "Tab", { cancelable: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(key(input, "Tab", { cancelable: true }).defaultPrevented).toBe(false);
    vi.restoreAllMocks();
  });

  it("follows its anchor and marks the commented text until it closes", async () => {
    const highlights = new Map<string, unknown>();
    vi.stubGlobal("CSS", { ...globalThis.CSS, highlights });
    vi.stubGlobal(
      "Highlight",
      class {
        readonly ranges: Range[];
        constructor(...ranges: Range[]) {
          this.ranges = ranges;
        }
      },
    );
    const thread = selection("Selected passage in a message");
    const anchorElement = document.body.appendChild(document.createElement("button"));
    const rects = vi.spyOn(anchorElement, "getClientRects");
    editor({
      anchorElement,
      selectionAnchor: {
        selection: { text: "Selected passage", start: 0, end: 16, entryId: "entry-1" },
        bubbles: [thread.querySelector<HTMLElement>(".chat-bubble")!],
      },
    });
    expect(highlights.get("openclaw-comment")).toMatchObject({ ranges: [expect.any(Range)] });
    rects.mockClear();
    anchorElement.style.left = "40px";
    await vi.waitFor(() => expect(rects).toHaveBeenCalled());
    removeChatSelectionPopup();
    expect(highlights.size).toBe(0);
    vi.unstubAllGlobals();
  });
});

it("keeps a dismissed pending annotation closed and focuses the next admitted editor", async () => {
  const options = {
    paneId: "pane-a",
    anchorRect: new DOMRect(100, 100, 120, 20),
    comment: "A draft comment",
    onSave: vi.fn(),
    onCancel: vi.fn(),
  };
  const pending = showChatAnnotationEditor(options, () => true);
  expect(dialog()).toBeNull();
  key(document, "Escape");
  expect(options.onCancel).toHaveBeenCalledOnce();
  const scrolled = showChatAnnotationEditor(options, () => true);
  document.dispatchEvent(new Event("scroll"));
  await Promise.all([pending, scrolled]);
  expect(dialog()).toBeNull();

  await expect(showChatAnnotationEditor(options, () => true)).resolves.toBe(true);
  expect(document.activeElement).toBe(document.querySelector(".chat-annotation-editor textarea"));
  expect(options.onSave).not.toHaveBeenCalled();
});
