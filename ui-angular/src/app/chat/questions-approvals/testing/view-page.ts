import { type Type } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { onTestFinished, vi } from "vitest";
import { overlaySettled } from "../../../shared/floating/testing/popover-dom";

/**
 * Shows one component with inputs, on the page. Call the `prepareJsdom…` functions first, or pass
 * `completeFrames` of `installDialogDom`.
 */
export async function renderView<T>(
  component: Type<T>,
  inputs: Readonly<Record<string, unknown>>,
  completeFrames: () => Promise<void> = overlaySettled,
) {
  const fixture: ComponentFixture<T> = TestBed.createComponent(component);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  const page = {
    fixture,
    root,
    view: fixture.componentInstance,
    /** Lets lazy parts load, answers arrive and overlays finish. */
    async settle() {
      for (let round = 0; round < 4; round += 1) {
        TestBed.tick();
        await vi.dynamicImportSettled();
        await completeFrames();
        await new Promise((resolve) => setTimeout(resolve));
      }
      TestBed.tick();
    },
    async set(next: Readonly<Record<string, unknown>>) {
      for (const [name, value] of Object.entries(next)) {
        fixture.componentRef.setInput(name, value);
      }
      await page.settle();
    },
    query: <E extends Element = HTMLElement>(selector: string) =>
      document.body.querySelector<E>(selector),
    all: (selector: string) => [...document.body.querySelectorAll<HTMLElement>(selector)],
    get<E extends Element = HTMLElement>(selector: string): E {
      const element = document.body.querySelector<E>(selector);
      if (!element) {
        throw new Error(`Nothing matches ${selector}`);
      }
      return element;
    },
    /** By its accessible name or, without one, its text. */
    button(name: string): HTMLButtonElement {
      const found = page
        .all("button, [role='menuitem'], [role='menuitemradio']")
        .find((node) => (node.getAttribute("aria-label") ?? page.text(node)) === name);
      if (!found) {
        throw new Error(`No button ${name}`);
      }
      // SAFETY: rows of a menu without `disabled` read as enabled.
      return found as HTMLButtonElement;
    },
    text: (node: Element | null) => node?.textContent?.replaceAll(/\s+/gu, " ").trim() ?? "",
    async click(target: HTMLElement) {
      target.click();
      await page.settle();
    },
    async toggle(selector: string, open: boolean) {
      const details = page.get<HTMLDetailsElement>(selector);
      details.open = open;
      details.dispatchEvent(new Event("toggle"));
      await page.settle();
    },
  };
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  await page.set(inputs);
  return page;
}
