/**
 * jsdom does not know `delegatesFocus`, so the focus of a Carbon control never reaches the native
 * one inside. Call it in `beforeAll`. It also waits for elements that a `@defer` block loads.
 */
export function delegateCarbonFocus(): void {
  for (const name of ["cds-button", "cds-select", "cds-text-input"]) {
    void customElements.whenDefined(name).then((element) => {
      (element.prototype as HTMLElement).focus = function (this: HTMLElement, options) {
        this.shadowRoot?.querySelector<HTMLElement>("button, input, select")?.focus(options);
      };
    });
  }
}

/** Types into the field, native or Carbon's, without a render of Angular. */
export function typeInto(field: HTMLElement, value: string): void {
  const input =
    field instanceof HTMLInputElement ? field : field.shadowRoot!.querySelector("input")!;
  input.value = value;
  input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
}
