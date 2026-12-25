import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { CommandPaletteElement } from "@ui/components/command-palette-contract.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { ShellCommandPaletteOwner } from "../frame/substitutes/command-palette-loading";
import { CommandPaletteLoading } from "./command-palette-loading";

let restoreDialog: () => void;
let container: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("localStorage", createStorageMock());
  vi.useFakeTimers();
  prepareJsdomForCarbon();
  restoreDialog = installDialogPolyfill();
  container = document.body;
});

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  restoreDialog();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const emptyActions = { request: () => {}, clear: () => {}, cancel: () => {}, pending: () => false };
function loaderHost<T extends object>(elements: T) {
  return {
    elements,
    shellNavigation: { chatNavigationOptions: () => undefined, navigate: () => {} },
  };
}
function mountLoading(state: ShellCommandPaletteOwner["loading"], onClose: () => void) {
  const fixture = TestBed.createComponent(CommandPaletteLoading);
  fixture.componentRef.setInput("state", state);
  fixture.componentInstance.dismiss.subscribe(onClose);
  TestBed.tick();
  return () => fixture.destroy();
}
function keydown(input: HTMLTextAreaElement, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
    ...options,
  });
  input.dispatchEvent(event);
  return event;
}
function compose(input: HTMLTextAreaElement, end = false, data?: string) {
  input.dispatchEvent(
    new CompositionEvent(end ? "compositionend" : "compositionstart", { bubbles: true, data }),
  );
}

async function mountLoader() {
  const foreground = document.createElement("textarea");
  foreground.value = "Keep this foreground draft";
  document.body.prepend(foreground);
  foreground.focus();
  foreground.setSelectionRange(5, 9, "backward");
  const owner = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  const state = runInInjectionContext(
    owner,
    () => new ShellCommandPaletteOwner(loaderHost({}), emptyActions).loading,
  );
  state.begin();
  const close = vi.fn(() => state.clear());
  const unmount = mountLoading(state, close);
  await Promise.resolve();
  TestBed.tick();
  const input = container.querySelector<HTMLTextAreaElement>(".cmd-palette__input")!;
  expect(document.activeElement).toBe(input);
  return { state, input, foreground, close, unmount, disposeOwner: () => owner.destroy() };
}

function type(input: HTMLTextAreaElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("cold command palette input custody", () => {
  it("accepts search input without a loading notice", async () => {
    const { input } = await mountLoader();
    type(input, "orchard");
    TestBed.tick();
    expect(input.value).toBe("orchard");
    expect(input.closest('[aria-busy="true"]')).not.toBeNull();
    expect(container.querySelector('.cmd-palette [role="status"]')).toBeNull();
  });

  it.each([false, true])(
    "queues a long cold prompt after composition settles (IME: %s)",
    async (ime) => {
      const { state, input } = await mountLoader();
      if (ime) {
        compose(input);
      }
      type(input, "Summarize the changes and explain the next steps in a new background task.");
      if (ime) {
        expect(state.mode()).toBe("search");
        compose(input, true);
        await vi.advanceTimersByTimeAsync(20);
      }
      expect(state.mode()).toBe("compose");
      keydown(input, { ctrlKey: true });
      expect(state.captureHandoff()()).toMatchObject({ value: input.value, submitRequested: true });
    },
  );

  it("never queues a mobile session submit while the palette loads", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
    const { state, input } = await mountLoader();
    type(input, "Keep this mobile prompt");
    expect(keydown(input).defaultPrevented).toBe(true);
    expect(state.submitRequested()).toBe(false);
    state.setMode("compose");
    for (const modifiers of [{}, { ctrlKey: true }, { metaKey: true }]) {
      const event = keydown(input, modifiers);
      expect(event.defaultPrevented).toBe(false);
      expect(state.submitRequested()).toBe(false);
    }
    expect(state.captureHandoff()()).toMatchObject({ value: "Keep this mobile prompt" });
  });

  it.each(["open", "toggle"] as const)(
    "preserves the %s intent when the retained palette is detached",
    async (action) => {
      const palette = () =>
        Object.assign(document.createElement("openclaw-command-palette"), {
          custodianAvailable: false,
          desktopAvailable: false,
          isOpen: false,
          openPalette: vi.fn<CommandPaletteElement["openPalette"]>(),
          togglePalette: vi.fn<CommandPaletteElement["togglePalette"]>(),
        });
      const detached = palette();
      container.append(detached);
      detached.remove();
      const host = loaderHost({ commandPalette: detached });
      const request = vi.fn<ConstructorParameters<typeof ShellCommandPaletteOwner>[1]["request"]>();
      const owner = new ShellCommandPaletteOwner(host, { ...emptyActions, request });
      owner[action]();
      mountLoading(owner.loading, () => {});
      await vi.dynamicImportSettled();
      TestBed.tick();
      expect(detached.openPalette).not.toHaveBeenCalled();
      expect(detached.togglePalette).not.toHaveBeenCalled();
      expect(request).toHaveBeenCalledOnce();
      const input = container.querySelector<HTMLTextAreaElement>(".cmd-palette__input");
      if (!input) {
        throw new Error("Expected the replacement palette's loading input");
      }
      type(input, "Keep the replacement intent");

      const replacement = palette();
      container.append(replacement);
      host.elements.commandPalette = replacement;
      owner.open();
      expect(replacement.openPalette).toHaveBeenCalledOnce();
      const take = replacement.openPalette.mock.calls[0]?.[0];
      expect(typeof take).toBe("function");
      expect(typeof take === "function" ? take() : undefined).toMatchObject({
        value: "Keep the replacement intent",
      });
      expect(owner.loading.active()).toBe(false);
    },
  );

  it.each(["typed", "pasted", "replaced", "dropped", "composing"])(
    "preserves only a typed mention trigger: %s",
    async (mode) => {
      const { state, input } = await mountLoader();
      const edit = (value: string, inputType: string, data: string) => {
        input.value = value;
        input.setSelectionRange(value.length, value.length);
        input.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType,
            data,
            isComposing: mode === "composing",
          }),
        );
      };
      keydown(input, { key: "Tab" });
      edit("Ask @", mode === "pasted" ? "insertFromPaste" : "insertText", "Ask @");
      edit("Ask @Al", "insertText", "Al");
      if (mode === "replaced") {
        edit("Ask @Alex", "insertFromPaste", "@Alex");
      }
      if (mode === "dropped") {
        edit("Ask @Alex", "insertFromDrop", "ex");
      }
      expect(state.captureHandoff()()?.mentionTrigger).toBe(mode === "typed" ? 4 : undefined);
      state.begin();
      expect(state.captureHandoff()()?.mentionTrigger).toBeUndefined();
    },
  );

  it.each(["transfer", "dismiss", "context retirement"] as const)(
    "handles pasted-file custody after %s",
    async (outcome) => {
      const { state, input } = await mountLoader();
      const file = new File(["image"], "clipboard.png", { type: "image/png" });
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: { items: [{ type: file.type, getAsFile: () => file }], getData: () => "" },
      });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      const take = state.captureHandoff();
      keydown(input, { ctrlKey: true });
      expect(state.submitRequested()).toBe(true);
      if (outcome !== "transfer") {
        if (outcome === "dismiss") {
          state.dismiss();
        } else {
          state.clear();
        }
        state.begin();
        expect(take()).toBeUndefined();
        const reopened = state.captureHandoff()();
        expect(reopened?.attachmentFiles).toEqual(outcome === "dismiss" ? [file] : undefined);
        expect(reopened?.submitRequested).toBeUndefined();
      } else {
        expect(take()).toMatchObject({ value: "", attachmentFiles: [file], submitRequested: true });
        expect(take()).toBeUndefined();
      }
    },
  );

  it("hands dropped non-image files to the canonical draft exactly once", async () => {
    const { state, input } = await mountLoader();
    const file = new File(["brief"], "brief.pdf", { type: "application/pdf" });
    const event = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files: [file] } });
    input.dispatchEvent(event);
    TestBed.tick();
    expect(event.defaultPrevented).toBe(true);
    expect(input.placeholder).toBe("What would you like to do with these files?");
    const take = state.captureHandoff();
    expect(take()?.attachmentFiles).toEqual([file]);
    expect(take()).toBeUndefined();
  });

  it.each([
    { modifier: { ctrlKey: true }, submit: true, value: "Start this background task" },
    { modifier: { metaKey: true }, submit: true, value: "Start this background task" },
    { modifier: {}, submit: false, value: "unsent prompt" },
  ])(
    "handles Enter without leaking a loading prompt ($modifier)",
    async ({ modifier, submit, value }) => {
      const { state, input, close } = await mountLoader();
      type(input, value);
      keydown(input, { key: "Tab" });
      const event = keydown(input, modifier);
      keydown(input, { ...modifier, repeat: true });
      TestBed.tick();
      expect(event.defaultPrevented).toBe(true);
      if (!submit) {
        expect(close).not.toHaveBeenCalled();
        expect(state.value()).toBe("unsent prompt");
        const newline = keydown(input, { shiftKey: true });
        expect(newline.defaultPrevented).toBe(false);
        expect(state.submitRequested()).toBe(false);
        return;
      }
      expect(input.readOnly).toBe(true);
      expect(container.querySelector(".cmd-palette__input")).toBe(input);
      const take = state.captureHandoff();
      expect(take()).toMatchObject({ value, submitRequested: true });
      expect(take()).toBeUndefined();
      state.begin();
      expect(state.captureHandoff()()?.submitRequested).not.toBe(true);
    },
  );

  it.each([
    { remount: false, value: "early draft continued", start: 6, end: 11 },
    { remount: true, value: "retain this selection", start: 3, end: 10 },
  ])(
    "hands off live text, selection and original focus (remounted: $remount)",
    async ({ remount, value, start, end }) => {
      const { state, input, foreground, close, unmount } = await mountLoader();
      expect(input.disabled).toBe(false);
      type(input, remount ? value : "early draft");
      const take = state.captureHandoff();
      type(input, value);
      input.setSelectionRange(start, end, "backward");
      if (remount) {
        unmount();
        mountLoading(state, close);
        TestBed.tick();
        const replacement = container.querySelector<HTMLTextAreaElement>(".cmd-palette__input")!;
        expect(replacement).not.toBe(input);
        expect(replacement.value).toBe(value);
        expect([
          replacement.selectionStart,
          replacement.selectionEnd,
          replacement.selectionDirection,
        ]).toEqual([start, end, "backward"]);
        await Promise.resolve();
      }
      expect(take()).toEqual({
        mode: undefined,
        value,
        selectionStart: start,
        selectionEnd: end,
        selectionDirection: "backward",
        returnFocus: foreground,
      });
      expect(foreground.value).toBe("Keep this foreground draft");
      expect([foreground.selectionStart, foreground.selectionEnd]).toEqual([5, 9]);
      expect(state.active()).toBe(false);
      expect(take()).toBeUndefined();
    },
  );

  it("keeps the composing field alive until its final input and selection commit", async () => {
    const { state, input } = await mountLoader();
    compose(input);
    type(input, "に");
    const accepted = vi.fn();
    const take = state.captureHandoff();
    state.handoff(() => accepted(take()));
    expect(accepted).not.toHaveBeenCalled();
    expect(state.waitingForComposition()).toBe(true);
    compose(input, true, "日本");
    type(input, "日本");
    input.setSelectionRange(1, 2, "backward");
    expect(accepted).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect(accepted).toHaveBeenCalledWith(
      expect.objectContaining({
        value: "日本",
        selectionStart: 1,
        selectionEnd: 2,
        selectionDirection: "backward",
      }),
    );
  });

  it.each(["composing", "commit-pending", "disposed"] as const)(
    "retires a composition handoff after %s",
    async (phase) => {
      const { state, input, disposeOwner } = await mountLoader();
      compose(input);
      type(input, "retired text");
      const accepted = vi.fn();
      state.handoff(accepted);
      const take = state.captureHandoff();
      if (phase !== "composing") {
        compose(input, true);
      }
      if (phase === "disposed") {
        disposeOwner();
      } else {
        state.clear();
        state.inputRef(undefined);
        state.captureInput();
        state.begin();
      }
      expect(take()).toBeUndefined();
      await vi.advanceTimersByTimeAsync(20);
      expect(accepted).not.toHaveBeenCalled();
      if (phase !== "disposed") {
        expect(state.value()).toBe("");
      }
    },
  );
});
