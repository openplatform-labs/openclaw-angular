import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TestConnection } from "@ui/components/desktop/desktop-mobile-keyboard.test-support.ts";
import { collectGarbageForTest } from "../../pages/chat/platform/testing/garbage-collection";
import { createDesktopMobileKeyboard } from "./desktop-mobile-keyboard";

// From desktop-mobile-keyboard.test.ts and desktop-mobile-keyboard-retention.test.ts of ui/src,
// which create the keyboard in a Solid root.

function createKeyboard(connection: () => TestConnection | null) {
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  return {
    keyboard: runInInjectionContext(injector, () => createDesktopMobileKeyboard(connection)),
    dispose: () => injector.destroy(),
  };
}

const pressShift = () =>
  new KeyboardEvent("keydown", { key: "Shift", code: "ShiftLeft", shiftKey: true });

it("keeps held modifiers when refilling the active input", () => {
  const connection = new TestConnection();
  const input = document.createElement("textarea");
  const { keyboard, dispose } = createKeyboard(() => connection);
  onTestFinished(dispose);
  keyboard.inputRef(input);
  input.addEventListener("input", (event) => keyboard.handleInput(event as InputEvent));
  keyboard.handleKeyboardEvent(pressShift());
  keyboard.reset(input);
  input.value += "p";
  input.dispatchEvent(new InputEvent("input", { inputType: "insertFromPaste", data: "p" }));

  expect(connection.events).toEqual([
    "keydown:ShiftLeft",
    "keyup:ShiftLeft",
    "text:p",
    "keydown:ShiftLeft",
  ]);
});

it.each(["reset", "dispose"] as const)(
  "releases held modifiers and the previous connection on %s without another event",
  async (release) => {
    const createHandoff = () => {
      let connection = new TestConnection();
      let controlling = true;
      const { keyboard, dispose } = createKeyboard(() => (controlling ? connection : null));
      keyboard.handleKeyboardEvent(pressShift());
      const previous = new WeakRef(connection);
      connection = new TestConnection();
      controlling = false;
      if (release === "reset") {
        keyboard.reset();
      } else {
        dispose();
      }
      return { keyboard, dispose, previous, replacement: connection };
    };
    const { keyboard, dispose, previous, replacement } = createHandoff();
    const unowned = new WeakRef(new TestConnection());

    await collectGarbageForTest();

    expect(unowned.deref()).toBeUndefined();
    expect(previous.deref()).toBeUndefined();
    expect(replacement).toBeInstanceOf(TestConnection);
    keyboard.reset();
    if (release === "reset") {
      dispose();
    }
  },
);
