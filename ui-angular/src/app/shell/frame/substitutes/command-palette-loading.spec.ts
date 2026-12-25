import type { LazyShellEvent } from "@ui/app/lazy-shell-action.ts";
import type { CommandPaletteElement } from "@ui/components/command-palette-contract.ts";
import { ShellCommandPaletteOwner } from "./command-palette-loading";

const actions = {
  request: vi.fn<(event: LazyShellEvent) => void>(),
  clear: () => undefined,
  cancel: () => undefined,
  pending: () => false,
};

function setup(elements: { commandPalette?: CommandPaletteElement } = {}) {
  const foreground = document.createElement("textarea");
  const input = document.createElement("textarea");
  document.body.append(foreground, input);
  onTestFinished(() => {
    foreground.remove();
    input.remove();
  });
  foreground.focus();
  const host = {
    elements,
    shellNavigation: { chatNavigationOptions: () => undefined, navigate: () => undefined },
  };
  const owner = new ShellCommandPaletteOwner(host, actions);
  const { loading } = owner;
  input.addEventListener("keydown", loading.handleKeydown);
  input.addEventListener("paste", loading.handlePaste);
  loading.begin();
  loading.inputRef(input);
  const type = (value: string, inputType = "insertText", data = value) => {
    input.value = value;
    input.setSelectionRange(value.length, value.length);
    loading.captureInput(value, new InputEvent("input", { inputType, data }));
  };
  const key = (init: KeyboardEventInit) => {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    input.dispatchEvent(event);
    return event;
  };
  return { host, owner, loading, input, foreground, type, key };
}

function paste(input: HTMLElement, file: File) {
  const event = new Event("paste", { cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { items: [{ type: file.type, getAsFile: () => file }] },
  });
  input.dispatchEvent(event);
  return event;
}

const image = () => new File(["image"], "clipboard.png", { type: "image/png" });

it("hands over the live text, its selection and the focus from before, once", () => {
  const { loading, input, foreground, type } = setup();
  type("early draft");
  const take = loading.captureHandoff();
  type("early draft continued");
  input.setSelectionRange(6, 11, "backward");
  expect(take()).toEqual({
    mode: undefined,
    value: "early draft continued",
    selectionStart: 6,
    selectionEnd: 11,
    selectionDirection: "backward",
    returnFocus: foreground,
  });
  expect(loading.active()).toBe(false);
  expect(take()).toBeUndefined();
});

it("asks for the message to be sent with the modifier only, and once", () => {
  const { loading, type, key } = setup();
  type("Start this background task");
  key({ key: "Tab" });
  expect(loading.mode()).toBe("compose");
  expect(key({ key: "Enter", shiftKey: true }).defaultPrevented).toBe(false);
  expect(key({ key: "Enter" }).defaultPrevented).toBe(true);
  expect(loading.submitRequested()).toBe(false);
  key({ key: "Enter", ctrlKey: true, metaKey: false });
  key({ key: "Enter", metaKey: true, ctrlKey: false });
  expect(loading.submitRequested()).toBe(true);
  expect(loading.captureHandoff()()).toMatchObject({ submitRequested: true });
  loading.begin();
  expect(loading.captureHandoff()()?.submitRequested).toBeUndefined();
});

it("waits for text that an input method composes", async () => {
  const { loading, type } = setup();
  loading.handleCompositionStart();
  type("Summarize the changes and explain the next steps in a new background task.");
  expect(loading.mode()).toBe("search");
  const open = vi.fn();
  loading.handoff(open);
  expect(open).not.toHaveBeenCalled();
  loading.handleCompositionEnd();
  await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  expect(loading.mode()).toBe("compose");
});

it.each([
  ["typed", "insertText", 4],
  ["pasted", "insertFromPaste", undefined],
] as const)("keeps a mention that was %s as %s", (_how, inputType, expected) => {
  const { loading, type, key } = setup();
  key({ key: "Tab" });
  type("Ask @", inputType, "Ask @");
  type("Ask @Al", "insertText", "Al");
  expect(loading.captureHandoff()()?.mentionTrigger).toBe(expected);
});

it("keeps pasted images when it is dismissed, and drops them with the gateway", () => {
  const { loading, input } = setup();
  const file = image();
  expect(paste(input, file).defaultPrevented).toBe(true);
  const take = loading.captureHandoff();
  loading.dismiss();
  loading.begin();
  expect(take()).toBeUndefined();
  expect(loading.captureHandoff()()?.attachmentFiles).toEqual([file]);

  loading.begin();
  loading.inputRef(input);
  paste(input, file);
  loading.clear();
  loading.begin();
  expect(loading.captureHandoff()()?.attachmentFiles).toBeUndefined();
});

it("opens the palette that replaced a detached one with what was typed", () => {
  const palette = () =>
    Object.assign(document.createElement("openclaw-command-palette"), {
      custodianAvailable: false,
      desktopAvailable: false,
      isOpen: false,
      openPalette: vi.fn<CommandPaletteElement["openPalette"]>(),
      togglePalette: vi.fn<CommandPaletteElement["togglePalette"]>(),
    });
  const detached = palette();
  const { host, owner, type } = setup({ commandPalette: detached });
  owner.open();
  expect(detached.openPalette).not.toHaveBeenCalled();
  expect(actions.request).toHaveBeenCalledOnce();
  type("Keep the replacement intent");
  const replacement = palette();
  document.body.append(replacement);
  onTestFinished(() => replacement.remove());
  host.elements.commandPalette = replacement;
  owner.open();
  const take = replacement.openPalette.mock.calls[0]?.[0];
  expect(typeof take === "function" ? take() : undefined).toMatchObject({
    value: "Keep the replacement intent",
  });
  expect(owner.loading.active()).toBe(false);
});
