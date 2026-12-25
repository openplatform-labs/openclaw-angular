import { DestroyRef, Directive, ElementRef, inject } from "@angular/core";
import { parseSidebarEntry, sidebarSectionForRoute } from "@ui/app-navigation.ts";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { SIDEBAR_HOST } from "./sidebar-context";

const PEEK_DELAY_MS = 300;

/**
 * While the sidebar is collapsed to its rail, resting the mouse on a section shows that section
 * beside the rail (`data-peek` on the sidebar). It goes when the mouse leaves the sidebar, and
 * stays when the click expands it.
 */
@Directive({
  selector: "[appRailPeek]",
  host: { "(pointerover)": "over($event)" },
})
export class RailPeek {
  private readonly owner = inject(SIDEBAR_HOST).owner;
  private readonly rail = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly stops: (() => void)[] = [];
  private sidebar: Element | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private previous: typeof this.owner.navigationView | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.stops.forEach((stop) => stop());
    });
  }

  protected over(event: PointerEvent): void {
    this.followSidebar();
    clearTimeout(this.timer);
    const section = sectionAt(event.target);
    const { owner } = this;
    if (
      !section ||
      event.pointerType === "touch" ||
      !owner.navigationCollapsed ||
      owner.onExitSettings ||
      isMobileNavLayout()
    ) {
      return;
    }
    const show = () => {
      this.previous ??= owner.navigationView;
      owner.navigationView = section;
      this.sidebar?.setAttribute("data-peek", "");
      owner.invalidate();
    };
    if (this.previous === undefined) {
      this.timer = setTimeout(show, PEEK_DELAY_MS);
    } else {
      show();
    }
  }

  private followSidebar(): void {
    if (this.sidebar) {
      return;
    }
    this.sidebar = this.rail.closest("openclaw-app-sidebar");
    if (this.sidebar) {
      this.stops.push(
        listen(this.sidebar, "pointerleave", () => this.end(true)),
        listen(this.sidebar, "click", (event) => this.click(event)),
      );
    }
  }

  private click(event: Event): void {
    if (this.previous === undefined) {
      clearTimeout(this.timer);
    } else if (!this.owner.navigationCollapsed) {
      this.end(false);
    } else if (
      event.composedPath().some((node) => node instanceof Element && node.matches("a[href]"))
    ) {
      this.end(true);
    }
  }

  private end(restore: boolean): void {
    clearTimeout(this.timer);
    if (this.previous === undefined) {
      return;
    }
    this.sidebar?.removeAttribute("data-peek");
    if (restore) {
      this.owner.navigationView = this.previous;
    }
    this.previous = undefined;
    this.owner.invalidate();
  }
}

function sectionAt(target: EventTarget | null) {
  const item =
    target instanceof Element
      ? target.closest("[data-navigation-view], [data-sidebar-entry]")
      : null;
  const view = item?.getAttribute("data-navigation-view");
  if (view === "sessions" || view === "online") {
    return view;
  }
  const entry = parseSidebarEntry(item?.getAttribute("data-sidebar-entry"));
  const section = entry?.type === "route" ? sidebarSectionForRoute(entry.route) : undefined;
  return section === "portals" ? undefined : section;
}
