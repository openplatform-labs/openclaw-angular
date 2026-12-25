import { signal } from "@angular/core";
import { activateMenuShortcut } from "@ui/components/menu-shortcut-activation.ts";
import { findMenuSearch } from "@ui/components/menu-shortcuts.ts";
import type { Overlay } from "@ui/components/overlay-types.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import {
  compareMenuElements,
  focusMenuRow,
  MENU_FORM_CONTROL_SELECTOR,
  ownsMenuTarget,
} from "@ui/components/solid/menu-form-controls.ts";

const TYPEAHEAD_RESET_MS = 350;
const ROW = '[role^="menuitem"]';
export const SEARCH_FIELD = 'input:is([data-search], [type="search"])';
const DISABLED = ':disabled, [aria-disabled="true"]:not([data-disabled-focusable])';

export interface MenuNavigationView {
  readonly rtl: () => boolean;
  /** Tab ran out of controls. False when the menu stays open. */
  leave(focus: "return" | "none"): boolean;
  tabTarget(backward: boolean): HTMLElement | undefined;
}

const follows = (node: Node, other: Node) =>
  Boolean(node.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);

/**
 * Keyboard use of one menu: roving focus, typing ahead, search field, form controls and Tab. It
 * reads the rows from the document, so rows and controls that callers render take part as well.
 *
 * The menu of ui/src gets this from @zag-js/menu, which ui-angular does not have.
 */
export class MenuNavigation {
  /** The row that keys start from: the focused one, or the one under the mouse. */
  readonly highlighted = signal<string | null>(null);
  private typed = "";
  private typedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly read: () => Overlay,
    private readonly view: MenuNavigationView,
  ) {}

  private get overlay(): Overlay {
    return this.read();
  }

  /** The rows of this menu without those of its submenus, in the order of the document. */
  rows(): HTMLElement[] {
    return this.owned(ROW);
  }

  focusableRows(): HTMLElement[] {
    return this.rows().filter((row) => !row.matches(DISABLED));
  }

  hasContent(): boolean {
    return this.owned(`${ROW}, ${MENU_FORM_CONTROL_SELECTOR}`).some(
      (node) => !node.hasAttribute("data-menu-chrome"),
    );
  }

  search(): HTMLInputElement | undefined {
    return this.owned(SEARCH_FIELD).find((node) => node instanceof HTMLInputElement);
  }

  focusEdge(edge: "first" | "last"): void {
    const initial =
      edge === "first"
        ? this.owned("[data-initial-focus], [autofocus]").find((node) => !node.matches(DISABLED))
        : undefined;
    const at = edge === "first" ? 0 : -1;
    const target = initial ?? this.focusableRows().at(at) ?? this.controls().at(at);
    if (target) {
      focusMenuRow(target);
    }
  }

  closed(): void {
    clearTimeout(this.typedTimer);
    this.typed = "";
    this.highlighted.set(null);
  }

  keydown(event: KeyboardEvent): void {
    const { key, target } = event;
    if (
      event.defaultPrevented ||
      event.isComposing ||
      !(target instanceof HTMLElement) ||
      !ownsMenuTarget(this.overlay, target)
    ) {
      return;
    }
    if (key === "Tab") {
      this.tab(event, target);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    // The registry sends Escape to the topmost overlay.
    if (this.handle(key, target, event)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  private handle(key: string, target: HTMLElement, event: KeyboardEvent): boolean {
    const row = target.closest<HTMLElement>(ROW);
    const step = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : undefined;
    if (target.matches(MENU_FORM_CONTROL_SELECTOR)) {
      return this.handleControl(key, target, row, step);
    }
    const search = step === -1 && row ? this.search() : undefined;
    if (search && row === this.rowAfter(search)) {
      search.focus({ preventScroll: true });
      return true;
    }
    if (step) {
      if (row) {
        this.move(row, step);
      } else {
        this.focusEdge(step === 1 ? "first" : "last");
      }
      return true;
    }
    const [forward, back] = this.view.rtl()
      ? ["ArrowLeft", "ArrowRight"]
      : ["ArrowRight", "ArrowLeft"];
    switch (key) {
      case "Home":
      case "End":
        focusRow(this.focusableRows().at(key === "Home" ? 0 : -1));
        return true;
      case forward:
        if (row?.matches('[aria-haspopup="menu"]')) {
          row.click();
        }
        return true;
      case back:
        if (this.overlay.parent?.surface.getAttribute("role") === "menu") {
          this.overlay.request(false, "return");
        }
        return true;
      case "Backspace":
        this.type(this.typed.slice(0, -1), row);
        return true;
    }
    if (key === "Enter" || (key === " " && !this.typed)) {
      row?.click();
      return true;
    }
    if (key.length !== 1) {
      return false;
    }
    const field = key === " " ? undefined : findMenuSearch(this.overlay.surface);
    if (field) {
      // The browser then types the key into the field.
      field.focus({ preventScroll: true });
      return false;
    }
    if (!this.typed) {
      activateMenuShortcut(this.overlay.surface, event);
      if (event.defaultPrevented) {
        return true;
      }
    }
    this.type(this.typed + key, row);
    return true;
  }

  /** Fields and buttons keep their own keys, except those that lead from them to the rows. */
  private handleControl(
    key: string,
    control: HTMLElement,
    row: HTMLElement | null,
    step: 1 | -1 | undefined,
  ): boolean {
    if (control.matches(SEARCH_FIELD)) {
      if (step !== 1 && key !== "Enter") {
        return false;
      }
      focusRow(this.rowAfter(control));
      return true;
    }
    if (!step || !(control instanceof HTMLButtonElement)) {
      return false;
    }
    if (row) {
      this.move(row, step);
      return true;
    }
    const rows = this.focusableRows();
    focusRow(
      step === 1
        ? (this.rowAfter(control) ?? rows[0])
        : (rows.findLast((candidate) => follows(candidate, control)) ?? rows.at(-1)),
    );
    return true;
  }

  private tab(event: KeyboardEvent, target: HTMLElement): void {
    const backward = event.shiftKey;
    const controls = this.controls();
    const row = target.closest<HTMLElement>(ROW);
    const inRow = row ? controls.find((control) => row.contains(control)) : undefined;
    // Between a row and the controls inside it.
    if (row && inRow && target === (backward ? inRow : row)) {
      event.preventDefault();
      (backward ? row : inRow).focus();
      return;
    }
    const candidates = controls.includes(target)
      ? [...controls, ...this.focusableRows()].toSorted(compareMenuElements)
      : controls;
    const next = backward
      ? candidates.findLast((candidate) => follows(candidate, target))
      : candidates.find((candidate) => follows(target, candidate));
    if (next) {
      event.preventDefault();
      next.focus();
      return;
    }
    const destination = this.view.tabTarget(backward);
    if (!destination) {
      // With the focus on the trigger again, the browser moves on from there.
      this.view.leave("return");
      return;
    }
    event.preventDefault();
    if (this.view.leave("none")) {
      focusProgrammatically(destination, { preventScroll: true });
    }
  }

  private move(from: HTMLElement, step: 1 | -1): void {
    const rows = this.rows().filter((row) => row === from || !row.matches(DISABLED));
    const next = rows.at((rows.indexOf(from) + step) % rows.length);
    if (next !== from) {
      focusRow(next);
    }
  }

  private type(text: string, from: HTMLElement | null): void {
    clearTimeout(this.typedTimer);
    this.typed = text;
    this.typedTimer = setTimeout(() => (this.typed = ""), TYPEAHEAD_RESET_MS);
    const [first] = text;
    if (!first) {
      return;
    }
    // The same key again and again walks through all rows with that letter.
    const query = ([...text].every((char) => char === first) ? first : text).toLocaleLowerCase();
    const rows = this.focusableRows();
    const start = Math.max(0, from ? rows.indexOf(from) : 0);
    const match = [...rows.slice(start), ...rows.slice(0, start)].find(
      (row) =>
        (query.length > 1 || row !== from) &&
        (row.getAttribute("aria-label") ?? row.textContent)
          .trim()
          .toLocaleLowerCase()
          .startsWith(query),
    );
    focusRow(match);
  }

  private rowAfter(control: HTMLElement): HTMLElement | undefined {
    return this.focusableRows().find((row) => follows(control, row));
  }

  /** What Tab reaches besides the rows. */
  private controls(): HTMLElement[] {
    return this.owned(MENU_FORM_CONTROL_SELECTOR).filter(
      (control) =>
        // A custom element passes the focus on to a field in its shadow root.
        (control.tabIndex >= 0 || control.shadowRoot?.delegatesFocus || control.closest(ROW)) &&
        !control.matches(':disabled, [aria-disabled="true"]') &&
        !control.closest("[inert]") &&
        control.checkVisibility({ checkVisibilityCSS: true }),
    );
  }

  private owned(selector: string): HTMLElement[] {
    const { surface } = this.overlay;
    return [...surface.querySelectorAll<HTMLElement>(selector)].filter(
      (node) => node.closest('[role="menu"]') === surface,
    );
  }
}

function focusRow(row: HTMLElement | undefined): void {
  if (row) {
    focusMenuRow(row);
  }
}
