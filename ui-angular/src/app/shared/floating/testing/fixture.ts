import type { Type } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { overlaySettled } from "./popover-dom";

export interface Page<T> {
  readonly fixture: ComponentFixture<T>;
  readonly host: T;
  readonly root: HTMLElement;
  /** Lets Angular render and overlays finish what they started. */
  settle(): Promise<void>;
  /** By CSS selector. Throws when there is none. */
  get(selector: string): HTMLElement;
  /** The accessible names of the open overlays with this role, the lowest one first. */
  openNames(role: string): (string | null)[];
}

export async function renderPage<T>(component: Type<T>): Promise<Page<T>> {
  const fixture = TestBed.createComponent(component);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  fixture.autoDetectChanges();
  const page: Page<T> = {
    fixture,
    host: fixture.componentInstance,
    root,
    async settle() {
      await fixture.whenStable();
      await overlaySettled();
      await fixture.whenStable();
    },
    get(selector) {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        throw new Error(`Nothing matches ${selector}.`);
      }
      return element;
    },
    openNames: (role) =>
      [...document.querySelectorAll<HTMLElement>(`[role="${role}"]`)]
        .filter((element) => element.matches(":popover-open"))
        .map((element) => element.getAttribute("aria-label")),
  };
  await page.settle();
  return page;
}

/** Sends a key to the focused element. Returns true when something used it. */
export function press(key: string, init: KeyboardEventInit = {}): boolean {
  const target = document.activeElement ?? document.body;
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    composed: true,
    ...init,
  });
  return !target.dispatchEvent(event);
}

export function point(target: Element, type: string, init: PointerEventInit = {}): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: !/enter|leave/u.test(type),
    cancelable: true,
    composed: true,
    pointerType: "mouse",
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

/** A press and release of the mouse, without what a browser does with the focus. */
export function clickOn(target: HTMLElement): void {
  point(target, "pointerdown");
  point(target, "pointerup");
  target.click();
}

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const focused = () => document.activeElement as HTMLElement | null;
