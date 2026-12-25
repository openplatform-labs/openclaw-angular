import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  Injectable,
  Injector,
  signal,
  untracked,
} from "@angular/core";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import {
  showToast,
  TOAST_VISIBLE_LIMIT,
  toastOwnerFor,
  type ToastEntry,
  type ToastLane,
  type ToastOptions,
} from "@ui/lib/toast.ts";
import { TOAST_HOST_TAG, ToastHostElement } from "./toast-host.element";

export type { ToastEntry, ToastLane, ToastOptions } from "@ui/lib/toast.ts";

/**
 * Signal view of the toast owner in ui/src/lib/toast.ts, which keeps lanes, deduplication,
 * timers and modal handoff. Toasts shown by ui/src modules appear here too.
 *
 * The host component uses the selector "openclaw-toast-host" and calls connectHost() from its
 * constructor. Toasts shown before that wait for it.
 */
@Injectable({ providedIn: "root" })
export class ToastService {
  readonly #injector = inject(Injector);
  readonly #host = signal<ToastHostElement | undefined>(undefined);

  /** At most this many toasts per lane are visible while the lane is closed. */
  readonly visibleLimit = TOAST_VISIBLE_LIMIT;
  /** Newest first. Entries with active false are animating out. */
  readonly entries = computed<readonly ToastEntry[]>(() => this.#host()?.entries() ?? []);
  readonly lanes = computed<Record<ToastLane, readonly ToastEntry[]>>(() => ({
    "top-center": this.#inLane("top-center"),
    "top-right": this.#inLane("top-right"),
    anchored: this.#inLane("anchored"),
  }));
  /** Lanes expanded by pointer, focus or touch. Their timers are paused. */
  readonly openLanes = computed<readonly ToastLane[]>(() => this.#host()?.openLanes() ?? []);

  /** Returns false when no host is connected yet and the toast has to wait. */
  show(options: ToastOptions): boolean {
    return untracked(() => showToast(options));
  }

  connectHost(element: HTMLElement, destroyRef = inject(DestroyRef)): void {
    if (!(element instanceof ToastHostElement)) {
      throw new Error(`The toast host component needs the selector "${TOAST_HOST_TAG}".`);
    }
    element.whenRendered = () => this.#nextRender();
    untracked(() => this.#host.set(element));
    destroyRef.onDestroy(() => {
      element.whenRendered = () => Promise.resolve(true);
      untracked(() => {
        if (this.#host() === element) {
          this.#host.set(undefined);
        }
      });
    });
  }

  /** Does nothing for a toast that is not dismissible. */
  dismiss(entry: ToastEntry): void {
    if (entry.options.dismissible !== false) {
      this.#owner()?.dismiss(entry.id, "dismiss");
    }
  }

  dismissAll(): void {
    this.#owner()?.dismissAll("dismiss");
  }

  /**
   * Runs the toast's action. For an action with a link, pass the click, auxclick or contextmenu
   * event: the toast stays when the browser opens the link itself, as in a new tab.
   */
  runAction({ id, options }: ToastEntry, event?: MouseEvent): void {
    const linkEvent = options.actionHref ? event : undefined;
    if (options.dismissible !== false && (!linkEvent || shouldHandleNavigationClick(linkEvent))) {
      this.#owner()?.dismiss(id, "action");
    }
    options.onAction?.(linkEvent);
  }

  /** Registers the element that contains a lane; undefined when it is removed. */
  setLaneElement(lane: ToastLane, element: HTMLElement | undefined): void {
    this.#owner()?.laneElement(lane, element);
  }

  setHovered(lane: ToastLane, hovered: boolean): void {
    this.#owner()?.hover(lane, hovered);
  }

  setFocused(lane: ToastLane, focused: boolean): void {
    this.#owner()?.focus(lane, focused);
  }

  /** Opens a lane until the next pointerdown outside it. */
  touch(lane: ToastLane): void {
    this.#owner()?.touch(lane);
  }

  /** Ends an anchored toast's exit early, once its own transition is over. */
  exitFinished(entry: ToastEntry): void {
    this.#owner()?.transitionEnd(entry.id);
  }

  #inLane(lane: ToastLane): readonly ToastEntry[] {
    return this.entries().filter((entry) => entry.lane === lane);
  }

  #owner() {
    const host = untracked(this.#host);
    return host && toastOwnerFor(host);
  }

  #nextRender(): Promise<boolean> {
    return new Promise((resolve) => {
      untracked(() => afterNextRender(() => resolve(true), { injector: this.#injector }));
    });
  }
}
