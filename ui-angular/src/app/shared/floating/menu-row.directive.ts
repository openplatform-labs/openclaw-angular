import { computed, Directive, inject, input } from "@angular/core";
import { MenuHost, type MenuItem } from "./menu-types";

/**
 * Makes an element a row of the menu around it. The menu puts it on the rows it draws. Use it for a
 * row of your own inside a `content` template or an `appMenuBody`:
 *
 *     <button type="button" [appMenuRow]="{ id: 'more', label: 'More' }">...</button>
 */
@Directive({
  selector: "[appMenuRow]",
  host: {
    "[id]": "id()",
    "[attr.role]": "role()",
    "[attr.tabindex]": "tabIndex()",
    "[attr.aria-label]": "item().label",
    "[attr.aria-checked]": "item().type ? !!item().checked : null",
    "[attr.aria-disabled]": 'item().disabled ? "true" : null',
    "[attr.aria-keyshortcuts]": "item().shortcut?.toUpperCase()",
    "[attr.title]": "item().title",
    "[attr.data-value]": "item().id",
    "[attr.data-shortcut]": "item().shortcut?.toLowerCase()",
    "[attr.data-variant]": "item().variant",
    "[attr.data-initial-focus]": 'item().initialFocus ? "" : null',
    "[attr.data-disabled-focusable]": 'focusableDisabled() ? "" : null',
    "[attr.data-highlighted]": 'highlighted() ? "" : null',
    "(click)": "menu.activate(item(), $event)",
    "(contextmenu)": "contextMenu($event)",
    "(focusin)": "menu.rowFocus(item().id)",
    "(pointermove)": "menu.rowPointerMove(item().id, $event)",
    "(pointerleave)": "menu.rowPointerLeave(item().id, $event)",
  },
})
export class MenuRow {
  readonly item = input.required<MenuItem>({ alias: "appMenuRow" });

  protected readonly menu = inject(MenuHost);
  protected readonly id = computed(() => this.menu.rowId(this.item().id));
  protected readonly role = computed(() => {
    const { type } = this.item();
    return type ? `menuitem${type}` : "menuitem";
  });
  protected readonly highlighted = computed(() => this.menu.highlighted() === this.item().id);
  protected readonly tabIndex = computed(() => (this.highlighted() ? 0 : -1));
  protected readonly focusableDisabled = computed(
    () => this.item().disabled && this.item().focusableWhenDisabled,
  );

  /** A link keeps the browser's own menu, also where the page around it opens another one. */
  protected contextMenu(event: MouseEvent): void {
    if (this.item().href !== undefined) {
      event.stopPropagation();
    }
  }
}
