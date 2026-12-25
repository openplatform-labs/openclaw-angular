import type { Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import type {} from "../../../shared/carbon/elements/text-input";
import type {} from "../../../shared/carbon/elements/toggle";

type CarbonField = HTMLElementTagNameMap["cds-text-input"];
export type CarbonButton = HTMLElement & { disabled: boolean };

const normalized = (text: string | null | undefined) => (text ?? "").replace(/\s+/gu, " ").trim();

/** Test support only. Finds parts of a view in the way a reader names them. */
export function viewQueries(root: ParentNode & Node) {
  const all = <T extends Element = HTMLElement>(selector: string) => [
    ...root.querySelectorAll<T>(selector),
  ];
  const query = <T extends Element = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector);
  const get = <T extends Element = HTMLElement>(selector: string): T => {
    const found = query<T>(selector);
    if (!found) {
      throw new Error(`Missing ${selector}`);
    }
    return found;
  };
  const nameOf = (button: Element) =>
    normalized(
      button.getAttribute("aria-label") ??
        button.querySelector(".sr-only")?.textContent ??
        button.textContent,
    );
  const findButton = (name: string) =>
    all<CarbonButton>("cds-button, button").find((button) => nameOf(button) === name) ?? null;
  const button = (name: string): CarbonButton => {
    const found = findButton(name);
    if (!found) {
      throw new Error(`No button "${name}" among: ${all("cds-button, button").map(nameOf)}`);
    }
    return found;
  };
  return {
    all,
    query,
    get,
    findButton,
    button,
    /** Everything that is written or spoken, with single spaces. */
    text: (element: Element | null = root instanceof Element ? root : null) =>
      normalized(
        [
          element?.textContent,
          ...[...(element?.querySelectorAll("[aria-label]") ?? [])].map((entry) =>
            entry.getAttribute("aria-label"),
          ),
        ].join(" "),
      ),
    texts: (selector: string) => all(selector).map((entry) => normalized(entry.textContent)),
    /** A settings row by its title. */
    row(title: string): HTMLElement {
      const found = all(".settings-row").find(
        (row) => normalized(row.querySelector(".settings-row__title")?.textContent) === title,
      );
      if (!found) {
        throw new Error(
          `No row "${title}" among: ${all(".settings-row__title").map((entry) => normalized(entry.textContent))}`,
        );
      }
      return found;
    },
    field: (label: string) =>
      all<CarbonField>("cds-text-input").find((field) => field.label === label) ?? null,
  };
}

export function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
}

/** The native input inside a Carbon text field. */
export function innerInput(field: CarbonField): HTMLInputElement {
  const input = field.shadowRoot?.querySelector("input");
  if (!input) {
    throw new Error("The field is not rendered yet");
  }
  return input;
}

/** Creates a component with its inputs and puts it into the document. */
export function mount<T>(component: Type<T>, inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  onTestFinished(() => fixture.destroy());
  TestBed.tick();
  return {
    fixture,
    element,
    ...viewQueries(element),
    set(name: string, value: unknown): void {
      fixture.componentRef.setInput(name, value);
      TestBed.tick();
    },
  };
}
