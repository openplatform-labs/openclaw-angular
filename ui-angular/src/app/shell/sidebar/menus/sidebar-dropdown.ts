import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { IconName } from "@ui/components/icon-data.ts";
import { Menu, type MenuEntries, type MenuItem } from "../../../shared/floating/menu";
import { openAtAnchor } from "../../../shared/session-actions/views/anchored-menu";
import { iconFor } from "../../../shared/ui/icons";

export type SidebarDropdownPosition = {
  readonly x: number;
  readonly y?: number;
  readonly top?: number;
  /** From the bottom edge of the window. The menu then grows upwards. */
  readonly bottom?: number;
  readonly placement?: "right-start" | "right-end";
};

export function sidebarMenuAction(
  id: string,
  label: string,
  icon: IconName | undefined,
  more: Partial<MenuItem> = {},
): MenuItem {
  return { id, label, icon: icon && iconFor(icon), ...more };
}

/**
 * A menu of the sidebar at a point of the window, open as long as the element exists. Render it
 * while the state has a position, and clear the position on `closed`.
 */
@Component({
  selector: "app-sidebar-dropdown",
  imports: [Menu],
  template: `
    <app-menu
      [label]="label()"
      [items]="items()"
      [placement]="placement()"
      [panelClass]="panel()"
      (itemSelect)="itemSelect.emit($event)"
      (beforeShow)="prepare()"
      (afterShow)="shown.emit()"
      (afterHide)="closed.emit()"
    />
  `,
  styleUrl: "./styles/sidebar-dropdown.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarDropdown {
  readonly position = input.required<SidebarDropdownPosition>();
  readonly label = input.required<string>();
  readonly items = input.required<MenuEntries>();
  readonly panelClass = input("");
  /** The button that gets the focus back. */
  readonly anchor = input<HTMLElement | null>(null);
  /** False leaves the focus where it is. */
  readonly focusOnOpen = input(true);

  /** `detail` is the item. `preventDefault()` keeps the menu open. */
  readonly itemSelect = output<CustomEvent<MenuItem>>();
  readonly shown = output();
  /** The menu has gone: by Escape, a choice, or a click outside. */
  readonly closed = output();
  readonly pointerEntered = output();
  readonly pointerLeft = output();

  readonly menu = viewChild.required(Menu);
  private readonly beside = computed(() => this.position().placement !== undefined);
  protected readonly placement = computed(() => {
    const { placement, bottom } = this.position();
    return placement ?? (bottom === undefined ? "bottom-start" : "top-start");
  });
  protected readonly panel = computed(() =>
    ["sidebar-customize-menu", this.panelClass(), this.beside() && "sidebar-customize-menu--beside"]
      .filter(Boolean)
      .join(" "),
  );
  private readonly point = computed(() => {
    const { x, y, top, bottom } = this.position();
    return { x, y: bottom === undefined ? (y ?? top ?? 0) : window.innerHeight - bottom };
  });

  constructor() {
    openAtAnchor(
      this.menu,
      () => ({
        anchor: this.point(),
        trigger: this.anchor(),
        focus: this.focusOnOpen() ? "first" : "none",
      }),
      () => this.closed.emit(),
    );
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const { surface } = this.menu().overlay;
      const enter = () => this.pointerEntered.emit();
      const leave = () => this.pointerLeft.emit();
      surface.addEventListener("pointerenter", enter);
      surface.addEventListener("pointerleave", leave);
      destroyRef.onDestroy(() => {
        surface.removeEventListener("pointerenter", enter);
        surface.removeEventListener("pointerleave", leave);
      });
    });
  }

  /** Typing goes to the menu, not into the composer of the chat. */
  protected prepare(): void {
    this.menu().overlay.surface.dataset["chatAutotypeExempt"] = "";
  }
}
