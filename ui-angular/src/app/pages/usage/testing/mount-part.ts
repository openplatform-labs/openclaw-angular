import type { InputSignalWithTransform, Provider, Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { registerUsageEnglish } from "@ui/i18n/locales/en-usage.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { onTestFinished } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import {
  overlaySettled,
  prepareJsdomForPopovers,
} from "../../../shared/floating/testing/popover-dom";

registerEnglishCatalog(registerUsageEnglish);
prepareJsdomForCarbon();
prepareJsdomForPopovers();

type Inputs<T> = {
  [
    K in keyof T as T[K] extends InputSignalWithTransform<unknown, never> ? K : never
  ]?: T[K] extends InputSignalWithTransform<unknown, infer Value> ? Value : never;
};

/** Renders one component of the usage page in the document. */
export async function mountPart<T>(
  component: Type<T>,
  inputs: Inputs<T> = {},
  providers: Provider[] = [],
) {
  if (providers.length > 0) {
    TestBed.configureTestingModule({ providers });
  }
  const fixture = TestBed.createComponent(component);
  const settle = async () => {
    await fixture.whenStable();
    await overlaySettled();
    await fixture.whenStable();
  };
  const set = async (next: Inputs<T>) => {
    for (const [name, value] of Object.entries(next)) {
      fixture.componentRef.setInput(name, value);
    }
    await settle();
  };
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.autoDetectChanges();
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  await settle();
  return { part: fixture.componentInstance, root, set, settle, destroy: () => fixture.destroy() };
}

const clean = (element: Element) => element.textContent.replace(/\s+/gu, " ").trim();

export function text(root: ParentNode | null | undefined, selector: string): string | undefined {
  const element = root?.querySelector(selector);
  return element ? clean(element) : undefined;
}

export function texts(root: ParentNode, selector: string): string[] {
  return [...root.querySelectorAll(selector)].map(clean);
}

export function all<E extends Element = HTMLElement>(root: ParentNode, selector: string): E[] {
  return [...root.querySelectorAll<E>(selector)];
}

/** Throws when there is none. */
export function one<E extends Element = HTMLElement>(root: ParentNode, selector: string): E {
  const element = root.querySelector<E>(selector);
  if (!element) {
    throw new Error(`Nothing matches ${selector}.`);
  }
  return element;
}

/** Sends a key to an element. Returns true when something used it. */
export function key(target: Element, name: string, init: KeyboardEventInit = {}): boolean {
  return !target.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }),
  );
}

export function typeInto(field: HTMLInputElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

export async function useLocale(locale: "en" | "de"): Promise<void> {
  await i18n.setLocale(locale);
  onTestFinished(async () => {
    await i18n.setLocale("en");
  });
}

/** Counts how often a date is formatted from now on. */
export function countDateFormats(): () => number {
  const prototype = Intl.DateTimeFormat.prototype;
  const original = Object.getOwnPropertyDescriptor(prototype, "format");
  if (!original?.get) {
    throw new Error("Intl.DateTimeFormat has no format getter.");
  }
  const read = original.get;
  let count = 0;
  Object.defineProperty(prototype, "format", {
    ...original,
    get(this: Intl.DateTimeFormat) {
      count += 1;
      return read.call(this) as Intl.DateTimeFormat["format"];
    },
  });
  onTestFinished(() => {
    Object.defineProperty(prototype, "format", original);
  });
  return () => count;
}
