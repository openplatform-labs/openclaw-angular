import { flush } from "../../../agents/state/testing/page-root";

/** Test support only. Finds and works the rows of a settings page, by what a person reads. */
export function found<T>(value: T | null | undefined, name: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${name}`);
  return value;
}

export const textOf = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();

export function rowTitled(container: ParentNode, title: string): HTMLElement {
  return found(
    [...container.querySelectorAll<HTMLElement>(".settings-row")].find(
      (row) => textOf(row.querySelector(".settings-row__title")) === title,
    ),
    `row "${title}"`,
  );
}

export const controlText = (row: Element) => textOf(row.querySelector(".settings-row__control"));
export const descriptionOf = (row: Element) => textOf(row.querySelector(".settings-row__desc"));
export const errorOf = (row: Element) => textOf(row.querySelector(".settings-row__error"));

export const BUTTONS = "button, a, cds-button, cds-link";

export function buttonsNamed(container: ParentNode, name: string): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(BUTTONS)].filter(
    (button) => (button.getAttribute("aria-label") ?? textOf(button)) === name,
  );
}

export function buttonNamed(container: ParentNode, name: string): HTMLElement {
  return found(buttonsNamed(container, name)[0], `button "${name}"`);
}

export function press(element: HTMLElement): void {
  element.click();
  flush();
}

export function switchIn(container: ParentNode, label?: string) {
  const toggles = [...container.querySelectorAll("cds-toggle")];
  return found(
    label === undefined ? toggles[0] : toggles.find((toggle) => toggle.labelText === label),
    `switch ${label ?? ""}`,
  );
}

/** What Carbon reports when a person uses the switch. */
export function flip(toggle: HTMLElementTagNameMap["cds-toggle"]): void {
  if (toggle.disabled) return;
  toggle.toggled = !toggle.toggled;
  toggle.dispatchEvent(
    new CustomEvent("cds-toggle-changed", {
      bubbles: true,
      composed: true,
      detail: { toggled: toggle.toggled },
    }),
  );
  flush();
}

export const selectIn = (container: ParentNode) =>
  found(container.querySelector("cds-select"), "list");

export const optionsOf = (container: ParentNode) =>
  [...container.querySelectorAll("cds-select-item")].map((option) => ({
    value: option.getAttribute("data-value"),
    label: textOf(option),
    selected: option.selected,
  }));

/** What Carbon reports when a person chooses from the list. */
export function choose(container: ParentNode, value: string): void {
  const select = selectIn(container);
  if (select.disabled) return;
  const item = found(
    container.querySelector<HTMLElementTagNameMap["cds-select-item"]>(
      `cds-select-item[data-value="${value}"]`,
    ),
    `option "${value}"`,
  );
  select.dispatchEvent(
    new CustomEvent("cds-select-selected", {
      bubbles: true,
      composed: true,
      detail: { value: item.value },
    }),
  );
  flush();
}

/** Types into a field and leaves it. */
export function change(field: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  flush();
}
