import { runInInjectionContext } from "@angular/core";
import { registryFor } from "@ui/components/overlay-registry.ts";
import type { Overlay } from "@ui/components/overlay-types.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { connectInvocationMenus } from "./picker-dismissal";

function mountMenus() {
  const injector = createPageInjector();
  const textarea = document.createElement("textarea");
  const element = document.createElement("div");
  const outside = document.createElement("button");
  document.body.append(textarea, element, outside);
  onTestFinished(() => {
    textarea.remove();
    element.remove();
    outside.remove();
  });
  const dismiss = vi.fn();
  let open = true;
  runInInjectionContext(injector, () =>
    connectInvocationMenus({
      element: () => (open ? element : null),
      textarea: () => textarea,
      dismiss,
    }),
  );
  const escape = (init: KeyboardEventInit = {}, target: HTMLElement = outside) => {
    const event = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };
  return { injector, textarea, element, outside, dismiss, escape, close: () => (open = false) };
}

it("closes the menus for a press outside of them", () => {
  const { element, outside, dismiss, injector } = mountMenus();
  element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(dismiss).not.toHaveBeenCalled();
  outside.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(dismiss).toHaveBeenCalledExactlyOnceWith("outside");
  injector.destroy();
  outside.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(dismiss).toHaveBeenCalledOnce();
});

it("closes them with Escape and returns to the text", () => {
  const { textarea, dismiss, escape, close } = mountMenus();
  expect(escape({ isComposing: true }).defaultPrevented).toBe(false);
  expect(escape().defaultPrevented).toBe(true);
  expect(dismiss).toHaveBeenCalledExactlyOnceWith("escape");
  expect(document.activeElement).toBe(textarea);
  close();
  expect(escape().defaultPrevented).toBe(false);
});

it("leaves Escape to an open picker and to the navigation", () => {
  const { dismiss, escape, outside } = mountMenus();
  const { stack } = registryFor(document);
  // SAFETY: only the open state of the top overlay is read.
  stack.push({ open: true } as Overlay);
  expect(escape().defaultPrevented).toBe(false);
  stack.pop();
  const nav = document.createElement("div");
  nav.className = "shell-nav";
  nav.setAttribute("aria-modal", "true");
  outside.replaceWith(nav);
  nav.append(outside);
  onTestFinished(() => nav.remove());
  expect(escape().defaultPrevented).toBe(false);
  expect(dismiss).not.toHaveBeenCalled();
});
