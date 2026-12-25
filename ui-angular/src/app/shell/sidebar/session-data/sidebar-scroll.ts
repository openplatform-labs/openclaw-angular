import { signal, type Signal } from "@angular/core";
import type { AppSidebarBase } from "@ui/components/app-sidebar-base.ts";
import type { SidebarSessionsScrollState } from "@ui/components/app-sidebar-session-types.ts";
import { observeScrollState } from "@ui/components/scroll-state-observer.ts";

export type SidebarScrollAnchor = { key: string; offset: number };

export type SidebarScrollHost = Pick<
  AppSidebarBase,
  "isConnected" | "navigationView" | "contextualSidebar" | "sidebarSnapshot"
> & { readonly snapshot: { capture(): void } };

const DEFAULT_ROW_FLOOR = 32;

/**
 * Scroll position of each sidebar view, and what a windowed list needs to stay in place.
 * Replaces ui/src/components/sidebar-context-controller.ts. The view passes its elements to
 * `connectScroller` and `connectContent` and calls the returned functions on destroy.
 */
export class SidebarScroll {
  readonly #host: SidebarScrollHost;
  readonly #positions = new Map<string, number>();
  readonly #anchors = new Map<string, SidebarScrollAnchor>();
  readonly #listeners = new Set<(delta: number) => void>();
  readonly #windows = new Set<() => readonly string[] | undefined>();
  readonly #state = signal<SidebarSessionsScrollState>("none");
  #rowFloor: number | undefined;
  #presentedKey = "sessions";
  #scroller: HTMLElement | undefined;
  #content: HTMLElement | undefined;
  #observation: ReturnType<typeof observeScrollState> | undefined;

  /** Where the view is scrolled to, for the fades at its ends. */
  readonly state: Signal<SidebarSessionsScrollState> = this.#state.asReadonly();

  constructor(host: SidebarScrollHost) {
    this.#host = host;
  }

  /** Smallest row height seen, which sizes rows that were not measured yet. */
  rowFloor(): number {
    return this.#rowFloor ?? this.#host.sidebarSnapshot?.rowFloor ?? DEFAULT_ROW_FLOOR;
  }

  captureRowFloor(height: number): void {
    this.#rowFloor = height;
    this.#host.snapshot.capture();
  }

  /** A windowed list registers the rows it shows. Undefined means it has not measured them. */
  registerWindow(read: () => readonly string[] | undefined): () => void {
    this.#windows.add(read);
    return () => this.#windows.delete(read);
  }

  windowKeys(): string[] | undefined {
    const keys = new Set<string>();
    for (const read of this.#windows) {
      const shown = read();
      if (!shown) {
        return undefined;
      }
      shown.forEach((key) => keys.add(key));
    }
    return [...keys];
  }

  element(): HTMLElement | undefined {
    return this.#scroller;
  }

  content(): HTMLElement | undefined {
    return this.#content;
  }

  connectScroller(element: HTMLElement): () => void {
    this.#scroller = element;
    const observation = observeScrollState(element, ({ scrollable, atStart, atEnd }) =>
      this.#state.set(!scrollable ? "none" : atStart ? "top" : atEnd ? "bottom" : "middle"),
    );
    this.#observation = observation;
    const scrolled = () => this.#scrolled(element);
    element.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      element.removeEventListener("scroll", scrolled);
      observation.disconnect();
      if (this.#observation === observation) {
        this.#observation = undefined;
        this.#scroller = undefined;
      }
    };
  }

  connectContent(element: HTMLElement): () => void {
    this.#content = element;
    const stop = this.observeContent(element);
    return () => {
      stop();
      if (this.#content === element) {
        this.#content = undefined;
      }
    };
  }

  /** Measures again when the content of the view grows or shrinks. */
  observeContent(element: HTMLElement): () => void {
    if (typeof ResizeObserver === "undefined") {
      return () => {};
    }
    const observer = new ResizeObserver(() => this.#observation?.schedule());
    observer.observe(element);
    return () => observer.disconnect();
  }

  readAnchor(): SidebarScrollAnchor | undefined {
    return this.#anchors.get(this.#key());
  }

  captureAnchor(anchor: SidebarScrollAnchor): void {
    this.#anchors.set(this.#presentedKey, anchor);
  }

  subscribeScroll(listener: (delta: number) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Call before another view renders. */
  capture(): void {
    if (this.#host.isConnected && this.#scroller && this.#key() !== this.#presentedKey) {
      this.#positions.set(this.#presentedKey, this.#scroller.scrollTop);
    }
  }

  /** Call after it rendered. */
  restore(): void {
    if (!this.#host.isConnected) {
      return;
    }
    const next = this.#key();
    if (next !== this.#presentedKey) {
      this.#presentedKey = next;
      if (this.#scroller) {
        this.#scroller.scrollTop = this.#positions.get(next) ?? 0;
      }
    }
    this.#observation?.schedule();
  }

  #scrolled(element: HTMLElement): void {
    const top = element.scrollTop;
    const delta = top - (this.#positions.get(this.#presentedKey) ?? 0);
    this.#positions.set(this.#presentedKey, top);
    this.#anchors.delete(this.#presentedKey);
    this.#listeners.forEach((listener) => listener(delta));
  }

  #key(): string {
    return this.#host.navigationView === "sessions"
      ? (this.#host.contextualSidebar?.key ?? "sessions")
      : this.#host.navigationView;
  }
}
