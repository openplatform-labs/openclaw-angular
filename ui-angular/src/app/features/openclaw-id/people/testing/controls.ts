/** Test support only. The checkboxes on screen, and the native control inside a Carbon element. */

type CarbonCheckbox = HTMLElementTagNameMap["cds-checkbox"];

export function checkboxes(root: ParentNode = document): CarbonCheckbox[] {
  return [...root.querySelectorAll("cds-checkbox")];
}

export function toggle(box: CarbonCheckbox | undefined): void {
  const control = box?.shadowRoot?.querySelector<HTMLInputElement>("input");
  if (!control) {
    throw new Error("There is no such checkbox.");
  }
  control.click();
}
