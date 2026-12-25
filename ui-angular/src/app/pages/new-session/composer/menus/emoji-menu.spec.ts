import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderComposer } from "../testing/composer-harness";

const originalExecCommand = Object.getOwnPropertyDescriptor(document, "execCommand");

beforeEach(() => {
  // jsdom has no editing commands. The menu inserts through one to keep the undo history.
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: (_command: string, _ui: boolean, text: string) => {
      const textarea = document.activeElement;
      if (!(textarea instanceof HTMLTextAreaElement)) {
        throw new Error("Expected focused composer");
      }
      textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, "end");
      textarea.dispatchEvent(
        new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }),
      );
      return true;
    },
  });
});

afterEach(() => {
  if (originalExecCommand) {
    Object.defineProperty(document, "execCommand", originalExecCommand);
  } else {
    Reflect.deleteProperty(document, "execCommand");
  }
});

function open(message = "", options: Parameters<typeof renderComposer>[0] = {}) {
  const onSubmit = vi.fn();
  const view = renderComposer({ message, onSubmit, ...options });
  const textarea = view.textarea();
  textarea.setSelectionRange(message.length, message.length);
  textarea.focus();
  view.settle();
  const items = () => view.composer.menus().emoji.state.items;
  return {
    ...view,
    onSubmit,
    items,
    ready: () =>
      vi.waitFor(() => {
        view.settle();
        expect(items().length).toBeGreaterThan(0);
      }),
    colon: () => {
      const event = new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: ":",
      });
      textarea.dispatchEvent(event);
      view.settle();
      return event;
    },
  };
}

it("suggests, moves and inserts with the keyboard", async () => {
  const view = open();
  view.type("Nice :smi");
  await view.ready();
  const input = () => view.composer.input();
  expect(input().ariaControls).not.toBeNull();
  const first = input().ariaActiveDescendant;
  expect(view.key("ArrowDown").defaultPrevented).toBe(true);
  expect(input().ariaActiveDescendant).not.toBe(first);
  view.key("ArrowUp");
  expect(view.key("Tab").defaultPrevented).toBe(true);
  expect(view.current().message).toBe("Nice 😄");
  expect(view.textarea().value).toBe("Nice 😄");
  expect(view.items()).toEqual([]);
  expect(view.onSubmit).not.toHaveBeenCalled();
});

it("discovers a restored draft on focus and converts a closing colon", async () => {
  const view = open(":smile");
  await view.ready();
  expect(view.colon().defaultPrevented).toBe(true);
  expect(view.current().message).toBe("😄");
});

it.each(["modifier", "background"])("suppresses held emoji acceptance in %s mode", async (mode) => {
  const onBackgroundSubmit = vi.fn();
  const view = open(":smi", { requiresModifier: true, onBackgroundSubmit });
  await view.ready();
  const keys = mode === "background" ? { ctrlKey: true, shiftKey: true } : {};
  view.key("Enter");
  expect(view.current().message).toBe("😄");
  expect(view.key("Enter", { ...keys, repeat: true }).defaultPrevented).toBe(true);
  expect(view.current().message).toBe("😄");
  expect(onBackgroundSubmit).not.toHaveBeenCalled();
  if (mode === "modifier") {
    view.textarea().dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
    expect(view.key("Enter").defaultPrevented).toBe(false);
    expect(view.onSubmit).not.toHaveBeenCalled();
  } else {
    expect(view.key("Enter", keys).defaultPrevented).toBe(true);
    expect(onBackgroundSubmit).toHaveBeenCalledOnce();
  }
});

it.each(["blur", "Escape", "outside"])("stays closed after %s", async (dismissal) => {
  const view = open(":smi");
  await view.ready();
  if (dismissal === "blur") {
    view.textarea().blur();
  } else if (dismissal === "Escape") {
    view.key("Escape");
  } else {
    view.composer.dismissMenus("outside");
  }
  view.settle();
  expect(view.items()).toEqual([]);
  view.textarea().dispatchEvent(new Event("select"));
  view.settle();
  expect(view.items()).toEqual([]);
  expect(view.current().message).toBe(":smi");
});

it("leaves composed, locked and terminal text alone", async () => {
  const view = open(":smile");
  await view.ready();
  view.textarea().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  view.settle();
  expect(view.items()).toEqual([]);
  expect(view.colon().defaultPrevented).toBe(false);
  view.textarea().dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
  view.change({ messageLocked: true });
  expect(view.items()).toEqual([]);
  expect(view.colon().defaultPrevented).toBe(false);
  view.change({ messageLocked: false, nativeTerminal: true });
  expect(view.colon().defaultPrevented).toBe(false);
  expect(view.current().message).toBe(":smile");
});
