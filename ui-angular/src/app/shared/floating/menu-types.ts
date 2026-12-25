import type { IconData } from "@ui/components/icon-data-types.ts";
import type { KeyboardShortcutCombo } from "@ui/lib/keyboard-shortcut-contract.ts";
import type { Signal, TemplateRef } from "@angular/core";
import type { CarbonIcon } from "../carbon/icon.directive";
import type { FloatingContent } from "./floating-content";

export type MenuIcon = CarbonIcon | IconData;

/** `detail` is the item. `preventDefault()` keeps the menu open and does not follow a link. */
export type MenuSelectEvent = CustomEvent<MenuItem>;

export type MenuItemContext = { readonly $implicit: MenuItem };

export interface MenuItem {
  readonly kind?: "item";
  /** Unique within its menu. Keeps the row and its focus while other values change. */
  readonly id: string;
  /** The accessible name, the text for typing ahead and, without `content`, what is shown. */
  readonly label: string;
  /** Shown instead of the label. */
  readonly content?: FloatingContent<MenuItemContext>;
  readonly icon?: MenuIcon | TemplateRef<MenuItemContext>;
  /** Quiet text at the end of the row. */
  readonly details?: FloatingContent<MenuItemContext>;
  /** One key that activates the item while the menu is open. Shown at the end of the row. */
  readonly shortcut?: string;
  /** The key works, but the row does not show it. */
  readonly shortcutHidden?: boolean;
  /** The shortcut that does the same everywhere, shown next to `shortcut`. */
  readonly shortcutAlias?: KeyboardShortcutCombo;
  readonly title?: string;

  readonly href?: string;
  readonly target?: string;
  readonly rel?: string;
  /** For a row with its own controls in `content`, which a button must not contain. */
  readonly element?: "div";

  readonly type?: "checkbox" | "radio";
  readonly checked?: boolean;
  readonly variant?: "danger";
  readonly disabled?: boolean;
  /** A disabled item that can get focus, so that its `title` explains why. */
  readonly focusableWhenDisabled?: boolean;
  /** Opens the menu with the focus here. */
  readonly initialFocus?: boolean;
  readonly closeOnSelect?: boolean;

  /** Makes this item open a submenu. A signal or function is read while the submenu is open. */
  readonly children?: MenuEntries;
  /** Shown above the items of the submenu, for example a search field. */
  readonly childContent?: FloatingContent;

  readonly class?: string;
  /** Other `data-` and `aria-` attributes of the row. */
  readonly attributes?: Readonly<Record<string, string | number | boolean | null | undefined>>;

  /** Runs before the menu's own `itemSelect`. */
  onSelect?(event: MenuSelectEvent): void;
  /** Of the submenu. `preventDefault()` keeps it closed. */
  onBeforeShow?(event: Event): void;
  onOpenChange?(open: boolean): void;
}

export type MenuEntry =
  | MenuItem
  | { readonly kind: "separator"; readonly id: string }
  | {
      readonly kind: "heading";
      readonly id: string;
      readonly label: string;
      /** A value or an action at the end. */
      readonly trailing?: FloatingContent;
    }
  | { readonly kind: "content"; readonly id: string; readonly content: FloatingContent }
  | {
      readonly kind: "group";
      readonly id: string;
      /** The accessible name. Use a heading entry for a visible one. */
      readonly label?: string;
      readonly class?: string;
      /** Other `data-` and `aria-` attributes of the element around the rows. */
      readonly attributes?: MenuItem["attributes"];
      readonly items: MenuEntries;
      /** Draws something around the rows, which it gets as a template. */
      readonly wrapper?: TemplateRef<{ $implicit: TemplateRef<unknown> }>;
    };

/** A signal or function is read when the menu renders its content, at the first opening or later. */
export type MenuEntries = readonly MenuEntry[] | (() => readonly MenuEntry[]);

/** What the rows of a menu need from it. Each menu gives it to the content that it renders. */
export abstract class MenuHost {
  abstract readonly highlighted: Signal<string | null>;
  abstract rowId(id: string): string;
  abstract activate(item: MenuItem, event: MouseEvent): void;
  abstract rowPointerMove(id: string, event: PointerEvent): void;
  abstract rowPointerLeave(id: string, event: PointerEvent): void;
  abstract rowFocus(id: string): void;
}
