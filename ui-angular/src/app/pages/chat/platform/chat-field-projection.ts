import { signal, untracked, type WritableSignal } from "@angular/core";
import { getActiveConsumer } from "@angular/core/primitives/signals";

/**
 * Substitute for ui/src/pages/chat/chat-field-projection.ts. Turns plain fields of a mutable
 * state object into tracked accessors. Reads and writes stay synchronous for plain code; a
 * signal exists only once a template, computed or effect has read the field. Writing a tracked
 * field inside a computed throws, as for any Angular signal.
 */
export function projectChatFields<T extends object>(owner: T, keys?: readonly (keyof T)[]): T;
export function projectChatFields(
  owner: object,
  keys: readonly PropertyKey[] = Object.keys(owner),
): object {
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, key);
    if (!descriptor?.configurable || !descriptor.writable || !("value" in descriptor)) {
      continue;
    }
    let value: unknown = descriptor.value;
    let publication: WritableSignal<unknown> | undefined;
    Object.defineProperty(owner, key, {
      configurable: true,
      enumerable: descriptor.enumerable,
      get() {
        if (getActiveConsumer()) {
          publication ??= untracked(() => signal(value));
          publication();
        }
        return value;
      },
      set(next: unknown) {
        if (Object.is(value, next)) {
          return;
        }
        value = next;
        publication?.set(next);
      },
    });
  }
  return owner;
}
