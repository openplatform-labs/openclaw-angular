import { DestroyRef, Directive, ElementRef, inject, SecurityContext } from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";

/** Lets `<cds-button disabled>` and `[disabled]="busy()"` both type-check, but not a string. */
export function flag(value: boolean | ""): boolean {
  return value !== false;
}

/** The dates of an event of cds-date-picker as Carbon writes them: "2026-12-10", or two with "/". */
export function isoDates(dates: readonly Date[]): string {
  return dates
    .map((date) => new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())))
    .map((date) => date.toISOString().slice(0, 10))
    .join("/");
}

/**
 * The events a template may bind on a Carbon element. The DOM's own type accepts any string as well,
 * so a misspelled event name would compile and never fire.
 */
export interface KnownEvents {
  <Name extends keyof HTMLElementEventMap>(
    type: Name,
    listener: (event: HTMLElementEventMap[Name]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  (
    type: `${"keydown" | "keyup"}.${string}`,
    listener: (event: KeyboardEvent) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
}

interface LitElement extends HTMLElement {
  requestUpdate(property: string, oldValue: unknown): void;
}

/**
 * Base of the generated directives in ./elements. A directive only hands typed inputs on to the
 * Carbon element, as properties. The marker attribute keeps page styles for focus off the element,
 * which draws its own (src/styles/_base.scss).
 */
@Directive({ host: { "data-cds": "" } })
export abstract class CarbonElement<T extends LitElement> {
  readonly element = inject<ElementRef<T>>(ElementRef).nativeElement;
  readonly #sanitizer = inject(DomSanitizer);

  // The property name and type come from the generator. Carbon declares enums where templates write
  // their string values, so a typed assignment would need a cast in every line.
  protected set(property: string, value: unknown): void {
    // Angular sanitizes the address of an <a>, but not the input of a directive.
    const safe =
      property === "href" && typeof value === "string"
        ? this.#sanitizer.sanitize(SecurityContext.URL, value)
        : value;
    Reflect.set(this.element, property, safe);
  }
}

/**
 * Base of the lists whose `value` selects an option. Carbon compares it with the options only when
 * it changes. Here the list also compares when options arrive later, change, move or leave.
 */
@Directive()
export abstract class CarbonList<T extends LitElement> extends CarbonElement<T> {
  #valueIsBound = false;

  constructor() {
    super();
    let known = "";
    const observer = new MutationObserver(() => {
      const options = [...this.element.querySelectorAll("[value]")]
        .map((option) => option.getAttribute("value"))
        .join("\n");
      // Without this comparison, a list that sorts its own options would never come to rest.
      if (this.#valueIsBound && options !== known) this.element.requestUpdate("value", null);
      known = options;
    });
    observer.observe(this.element, { childList: true, subtree: true, attributeFilter: ["value"] });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  protected override set(property: string, value: unknown): void {
    this.#valueIsBound ||= property === "value";
    super.set(property, value);
  }
}
