import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { restoreDialogFocus } from "./dialog-focus";
import { openModalLayer } from "./modal-layer";

let trigger: HTMLButtonElement;
let surface: HTMLElement;
let inside: HTMLButtonElement;

beforeEach(() => {
  trigger = document.body.appendChild(document.createElement("button"));
  surface = document.body.appendChild(document.createElement("div"));
  inside = surface.appendChild(document.createElement("button"));
  inside.focus();
});
afterEach(() => document.body.replaceChildren());

const restore = (returnFocusOverride?: HTMLElement | null) =>
  restoreDialogFocus({ returnFocus: trigger, returnFocusOverride }, surface);

it("returns focus to the trigger and announces it", () => {
  const restored = vi.fn();
  trigger.addEventListener("openclaw:restore-focus", restored);
  restore();
  expect(document.activeElement).toBe(trigger);
  expect(restored).toHaveBeenCalledOnce();
});

it("prefers the override and leaves focus alone when suppressed", () => {
  const other = document.body.appendChild(document.createElement("button"));
  restore(other);
  expect(document.activeElement).toBe(other);
  trigger.focus();
  restore(null);
  expect(document.activeElement).toBe(document.body);
});

it("does not take focus the user already moved elsewhere", () => {
  const other = document.body.appendChild(document.createElement("button"));
  other.focus();
  restore();
  expect(document.activeElement).toBe(other);
});

it("waits one turn for an inert trigger", async () => {
  trigger.setAttribute("inert", "");
  restore();
  expect(document.activeElement).toBe(inside);
  trigger.removeAttribute("inert");
  await Promise.resolve();
  expect(document.activeElement).toBe(trigger);
});

it("publishes the modal state once per outermost layer", () => {
  const states: unknown[] = [];
  const listener = (event: Event) => {
    states.push(event instanceof CustomEvent ? event.detail : undefined);
  };
  window.addEventListener("openclaw:native-modal-state", listener);
  const closeOuter = openModalLayer(surface);
  const closeInner = openModalLayer(inside);
  expect([...(document.openClawModalLayers ?? [])]).toEqual([surface, inside]);
  closeInner();
  closeOuter();
  closeOuter();
  window.removeEventListener("openclaw:native-modal-state", listener);
  expect(states).toEqual([{ open: true }, { open: false }]);
});
