import {
  ApplicationRef,
  type ComponentRef,
  createComponent,
  EnvironmentInjector,
  type Type,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { flush } from "../../../agents/state/testing/page-root";

/** Test support only. Shows a component in the document until the test ends. */
export function draw<T>(
  component: Type<T>,
  inputs: Record<string, unknown>,
): { host: HTMLElement; ref: ComponentRef<T>; set(changes: Record<string, unknown>): void } {
  const ref = createComponent(component, {
    environmentInjector: TestBed.inject(EnvironmentInjector),
    hostElement: document.body.appendChild(document.createElement("div")),
  });
  const set = (changes: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(changes)) {
      ref.setInput(name, value);
    }
    flush();
  };
  TestBed.inject(ApplicationRef).attachView(ref.hostView);
  set(inputs);
  const host: HTMLElement = ref.location.nativeElement;
  onTestFinished(() => {
    ref.destroy();
    host.remove();
  });
  return { host, ref, set };
}

export const textOf = (element: Element | null | undefined): string =>
  element?.textContent?.replaceAll(/\s+/gu, " ").trim() ?? "";

type Control = HTMLElement & { disabled: boolean };

/** The native or Carbon button with this text or accessible name. */
export function findButton(root: ParentNode, name: string): Control | undefined {
  return [...root.querySelectorAll<Control>("button, cds-button")].find(
    (button) => textOf(button) === name || button.getAttribute("aria-label") === name,
  );
}

export function buttonIn(root: ParentNode, name: string): Control {
  const button = findButton(root, name);
  if (!button) {
    throw new Error(`There is no button "${name}".`);
  }
  return button;
}

/** Types into a native field. */
export function type(field: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}
