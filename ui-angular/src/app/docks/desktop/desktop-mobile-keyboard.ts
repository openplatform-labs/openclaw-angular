import { DestroyRef, inject } from "@angular/core";
import type { DesktopConnectionHandle } from "@ui/components/desktop/desktop-client.ts";
import { isApplePlatform } from "@ui/lib/keyboard-shortcut-contract.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

/** Always in the field, so that a software keyboard has something to delete. */
const MOBILE_KEYBOARD_SENTINEL = "________________";

export type DesktopMobileKeyboard = ReturnType<typeof createDesktopMobileKeyboard>;

/**
 * Sends what a software keyboard types into a hidden field to the remote desktop. Replaces
 * desktop-mobile-keyboard.ts of ui/src.
 */
export function createDesktopMobileKeyboard(
  connectionTarget: () => DesktopConnectionHandle | null,
) {
  let value = MOBILE_KEYBOARD_SENTINEL;
  let field: HTMLTextAreaElement | undefined;
  let modifierConnection: DesktopConnectionHandle | null = null;
  const modifiers = new Map<string, KeyboardEvent>();
  const stopBlur = listen(window, "blur", () => modifiers.clear());
  const stopKeyup = listen(window, "keyup", handleWindowKeyup, true);
  inject(DestroyRef).onDestroy(() => {
    stopBlur();
    stopKeyup();
    reset();
  });

  function handleWindowKeyup(event: Event): void {
    if (
      !(event instanceof KeyboardEvent) ||
      !event.isTrusted ||
      event.composedPath()[0] === field ||
      !modifiers.has(event.code)
    ) {
      return;
    }
    const connection = currentConnection();
    if (!connection || !modifiers.delete(event.code)) {
      return;
    }
    connection.sendKeyboardEvent(event);
  }

  function focus(event?: MouseEvent): void {
    const connection = currentConnection();
    if (event && connection) {
      reconcileModifiers(event, connection);
    }
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(field.value.length, field.value.length);
  }

  function reset(input?: HTMLTextAreaElement): void {
    if (!input) {
      modifiers.clear();
      modifierConnection = null;
    }
    value = MOBILE_KEYBOARD_SENTINEL;
    const target = input ?? field;
    if (target) {
      target.value = MOBILE_KEYBOARD_SENTINEL;
    }
  }

  function handleKeyboardEvent(event: KeyboardEvent): void {
    const connection = currentConnection();
    if (!connection) {
      return;
    }
    if (event.type === "keydown") {
      reconcileModifiers(event, connection);
    }
    if (
      !event.isComposing &&
      !event.altKey &&
      (isApplePlatform() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) &&
      event.key.toLowerCase() === "v"
    ) {
      return;
    }
    if (["Meta", "Control", "Shift", "Alt"].includes(event.key)) {
      if (event.type === "keydown") {
        modifiers.set(event.code, event);
      } else {
        modifiers.delete(event.code);
      }
    }
    connection.sendKeyboardEvent(event);
    event.preventDefault();
  }

  function handleInput(event: InputEvent): void {
    const input = event.currentTarget as HTMLTextAreaElement;
    const connection = currentConnection();
    if (!connection) {
      reset(input);
      return;
    }
    const nextValue = input.value;
    const pastedModifiers = event.inputType === "insertFromPaste" ? [...modifiers.values()] : [];
    for (const modifier of pastedModifiers) {
      connection.sendKeyboardEvent(new KeyboardEvent("keyup", modifier));
    }
    let prefixLength = 0;
    for (const character of value) {
      if (!nextValue.startsWith(character, prefixLength)) {
        break;
      }
      prefixLength += character.length;
    }
    for (
      let remaining = Array.from(value.slice(prefixLength)).length;
      remaining > 0;
      remaining -= 1
    ) {
      connection.sendBackspace();
    }
    connection.sendText(nextValue.slice(prefixLength));
    for (const modifier of pastedModifiers) {
      connection.sendKeyboardEvent(modifier);
    }
    if (nextValue.length < 1 || nextValue.length > MOBILE_KEYBOARD_SENTINEL.length * 2) {
      reset(input);
      return;
    }
    value = nextValue;
  }

  function reconcileModifiers(
    event: MouseEvent | KeyboardEvent,
    connection: DesktopConnectionHandle,
  ): void {
    if (!event.isTrusted) {
      return;
    }
    for (const [code, modifier] of modifiers) {
      if (!event.getModifierState(modifier.key)) {
        modifiers.delete(code);
        connection.sendKeyboardEvent(new KeyboardEvent("keyup", modifier));
      }
    }
  }

  function currentConnection(): DesktopConnectionHandle | null {
    const connection = connectionTarget();
    if (connection !== modifierConnection) {
      modifiers.clear();
      modifierConnection = connection;
    }
    return connection;
  }
  return {
    inputRef(element: HTMLTextAreaElement | undefined): void {
      if (element) {
        field = element;
        field.value = value;
      }
    },
    focus,
    reset,
    handleKeyboardEvent,
    handleInput,
  };
}
