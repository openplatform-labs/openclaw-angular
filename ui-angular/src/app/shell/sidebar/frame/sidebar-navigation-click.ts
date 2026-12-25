import { DestroyRef, Directive, ElementRef, inject, input, output } from "@angular/core";
import { parseSidebarEntry, type SidebarZoneEntry } from "@ui/app-navigation.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

/**
 * A plain click on a link or button of a list of pages, before the link itself handles it. The
 * value is the entry of the `data-sidebar-entry` around it, or null.
 */
@Directive({ selector: "[appSidebarNavigationClick]" })
export class SidebarNavigationClick {
  /** Which elements in the list count. */
  readonly selector = input.required<string>({ alias: "appSidebarNavigationClick" });
  readonly sidebarNavigate = output<SidebarZoneEntry | null>();

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const stop = listen(element, "click", (event) => this.click(event), true);
    inject(DestroyRef).onDestroy(stop);
  }

  private click(event: MouseEvent): void {
    const path = event.composedPath().filter((node) => node instanceof Element);
    if (
      !shouldHandleNavigationClick(event) ||
      !path.some((element) => element.matches(this.selector()))
    ) {
      return;
    }
    const row = path.find((element) => element.hasAttribute("data-sidebar-entry"));
    this.sidebarNavigate.emit(
      row ? parseSidebarEntry(row.getAttribute("data-sidebar-entry")) : null,
    );
  }
}
