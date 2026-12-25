import {
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  type OnInit,
} from "@angular/core";
import { isApplePlatform } from "@ui/lib/keyboard-shortcut-contract.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import type { Menu } from "./menu";

/** Makes a button open a menu below it: `<button [appMenuTrigger]="menu">`. */
@Directive({
  selector: "[appMenuTrigger]",
  host: {
    "aria-haspopup": "menu",
    "[attr.aria-controls]": "menu().panelId",
    "[attr.aria-expanded]": "expanded()",
    "(pointerdown)": "pointerDown($event)",
    "(click)": "click($event)",
    "(keydown)": "keydown($event)",
  },
})
export class MenuTrigger implements OnInit {
  readonly menu = input.required<Menu>({ alias: "appMenuTrigger" });
  /** Where the focus goes after a click with the mouse. Keys always lead into the menu. */
  readonly pointerFocus = input<"menu" | "trigger">("menu", { alias: "appMenuTriggerFocus" });
  /** Another element that the menu is placed beside. */
  readonly positionAnchor = input<HTMLElement | undefined>(undefined, {
    alias: "appMenuTriggerAnchor",
  });

  private readonly destroyRef = inject(DestroyRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly expanded = computed(
    () => this.menu().isOpen() && this.menu().trigger() === this.element,
  );

  ngOnInit(): void {
    this.destroyRef.onDestroy(this.menu().useTrigger(this.element));
  }

  protected pointerDown(event: PointerEvent): void {
    const primary = event.button === 0 && !(event.ctrlKey && isApplePlatform());
    if (primary && event.pointerType !== "touch") {
      // Keeps the selection of a text, and the focus of an editor until the menu takes it.
      event.preventDefault();
    }
  }

  protected click(event: MouseEvent): void {
    if (this.unavailable()) {
      return;
    }
    if (this.expanded()) {
      this.menu().close();
    } else if (event.detail === 0 || this.pointerFocus() === "menu") {
      this.show("first");
    } else {
      focusProgrammatically(this.element, { preventScroll: true });
      this.show("none");
    }
  }

  protected keydown(event: KeyboardEvent): void {
    const { key } = event;
    const edge = key === "ArrowUp" ? "last" : "first";
    if (
      event.target !== this.element ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !["ArrowDown", "ArrowUp", "Enter", " "].includes(key) ||
      this.unavailable()
    ) {
      return;
    }
    event.preventDefault();
    this.show(edge);
  }

  private show(focus: "first" | "last" | "none"): void {
    this.menu().openFrom(this.element, { focus, positionAnchor: this.positionAnchor() });
  }

  private unavailable(): boolean {
    return this.element.matches(':disabled, [aria-disabled="true"]');
  }
}

/**
 * Opens a menu where the pointer is: `<li [appContextMenu]="menu">`. The keyboard key for context
 * menus opens it at the focused element.
 */
@Directive({ selector: "[appContextMenu]", host: { "(contextmenu)": "open($event)" } })
export class ContextMenu {
  /** Without a menu the browser shows its own. */
  readonly menu = input.required<Menu | undefined>({ alias: "appContextMenu" });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected open(event: MouseEvent): void {
    const menu = this.menu();
    if (!menu || menu.disabled() || event.defaultPrevented) {
      return;
    }
    event.preventDefault();
    const { activeElement } = this.element.ownerDocument;
    const focused =
      activeElement instanceof HTMLElement && this.element.contains(activeElement)
        ? activeElement
        : this.element;
    let { clientX: x, clientY: y } = event;
    if (x === 0 && y === 0) {
      ({ left: x, bottom: y } = focused.getBoundingClientRect());
    }
    menu.openAt({ x, y }, { returnTarget: focused });
  }
}
