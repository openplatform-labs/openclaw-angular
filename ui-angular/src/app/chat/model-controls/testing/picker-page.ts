import { reflectComponentType, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished, vi } from "vitest";
import { overlaySettled } from "../../../shared/floating/testing/popover-dom";

// jsdom has no animations.
Element.prototype.animate ??= () =>
  Object.assign(new EventTarget(), { cancel: () => undefined }) as Animation;

/** Test support only. A view on the page, and what a person does with it. */
export async function mountView<T>(
  component: Type<T>,
  inputs: Record<string, unknown>,
  surround = "",
) {
  const fixture = TestBed.createComponent(component);
  const page = document.createElement("div");
  page.innerHTML = `${surround}<button id="outside">Outside</button>`;
  const root = fixture.nativeElement as HTMLElement;
  page.append(root);
  document.body.append(page);
  onTestFinished(() => {
    fixture.destroy();
    page.remove();
  });
  const settle = async () => {
    await fixture.whenStable();
    await overlaySettled();
    await fixture.whenStable();
  };
  const set = (next: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(next)) {
      if (!reflectComponentType(component)?.inputs.some((entry) => entry.templateName === name)) {
        throw new Error(`${component.name} has no input ${name}`);
      }
      fixture.componentRef.setInput(name, value);
    }
  };
  const update = async (next: Record<string, unknown>) => {
    set(next);
    await settle();
  };
  set(inputs);
  fixture.autoDetectChanges();
  await settle();

  const find = <E extends HTMLElement = HTMLElement>(selector: string) =>
    page.querySelector<E>(selector);
  const get = <E extends HTMLElement = HTMLElement>(selector: string): E => {
    const element = find<E>(selector);
    if (!element) {
      throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
  };
  return {
    fixture,
    root,
    settle,
    update,
    find,
    get,
    all: (selector: string) => [...page.querySelectorAll<HTMLElement>(selector)],
    text: (selector: string) => get(selector).textContent.replaceAll(/\s+/gu, " ").trim(),
    /** For panels whose code loads on the first opening. */
    async appears(selector: string): Promise<HTMLElement> {
      await vi.waitFor(() => get(selector), { timeout: 5_000 });
      await settle();
      return get(selector);
    },
    async click(selector: string, detail = 1) {
      const target = get(selector);
      target.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail }),
      );
      await settle();
    },
    async press(key: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        composed: true,
        ...init,
      });
      (document.activeElement ?? document.body).dispatchEvent(event);
      await settle();
      return event;
    },
  };
}

export type View = Awaited<ReturnType<typeof mountView>>;
