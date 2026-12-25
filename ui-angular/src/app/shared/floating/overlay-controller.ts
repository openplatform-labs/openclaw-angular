import {
  afterRenderEffect,
  ChangeDetectorRef,
  DestroyRef,
  inject,
  type ModelSignal,
  signal,
  untracked,
} from "@angular/core";
import {
  createOverlayAnchor,
  type OverlayAnchorBinding,
  type OverlayPlacement,
} from "@ui/components/overlay-anchor.ts";
import { createOverlay, findOverlayParent } from "@ui/components/overlay-lifecycle.ts";
import type { Overlay, OverlayFocusIntent, OverlayOptions } from "@ui/components/overlay-types.ts";
import { acquireNativeOverlaySurface } from "@ui/lib/native-overlay-occlusion.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

export type { Overlay, OverlayFocusIntent, OverlayPlacement };

export interface OverlayControllerView {
  readonly id: () => string;
  readonly surface: () => HTMLElement;
  readonly placement: () => OverlayPlacement;
  readonly disabled: () => boolean;
  /** Drops the content while closed. Otherwise it stays after the first opening. */
  readonly transient: () => boolean;
  /** By default the overlay that holds the trigger. */
  readonly parent?: () => Overlay | undefined;
  /** Read once, at the first opening. */
  readonly options?: () => OverlayOptions;
  /** Runs when the surface is known, before the first opening. Returns its cleanup. */
  connected?(overlay: Overlay): () => void;
  opened?(open: boolean): void;
  beforeShow?(event: Event): void;
  beforeHide?(event: Event): void;
  afterShow?(event: Event): void;
  afterHide?(event: Event): void;
}

export type OpenOptions = {
  /** Positions the surface when that is not the trigger. */
  readonly positionAnchor?: HTMLElement | SVGElement;
  /** Gets the focus back. By default the trigger. */
  readonly returnTarget?: HTMLElement;
  readonly focus?: OverlayFocusIntent;
};

/**
 * Ties the shared overlay registry of ui/src to a component with a `popover="manual"` surface. The
 * registry owns the stack, Escape, light dismissal and the return of focus. Nothing is registered
 * before the first opening, so closed overlays cost nothing.
 *
 * Create it in an injection context of the component that renders the surface.
 */
export class OverlayController {
  readonly isOpen = signal(false);
  /** Whether the component has to render the content. */
  readonly mounted = signal(false);
  readonly trigger = signal<HTMLElement | undefined>(undefined);

  private readonly changes = inject(ChangeDetectorRef);
  private overlayValue: Overlay | undefined;
  private defaultTrigger: HTMLElement | undefined;
  private anchor: OverlayAnchorBinding | undefined;
  private positionAnchor: HTMLElement | SVGElement | undefined;
  private cleanup: (() => void)[] = [];
  /** False while the rendered content may be older than what an opening would show. */
  private rendered = false;
  private destroyed = false;

  constructor(private readonly view: OverlayControllerView) {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.overlayValue?.dispose();
      this.cleanup.splice(0).forEach((stop) => stop());
      this.unbindAnchor();
    });
  }

  /** Throws before the component has rendered. */
  get overlay(): Overlay {
    return (this.overlayValue ??= untracked(() => this.connect()));
  }

  openFrom(trigger: HTMLElement, { positionAnchor, returnTarget, focus }: OpenOptions = {}) {
    if (this.destroyed) {
      return false;
    }
    return untracked(() => {
      const { overlay } = this;
      if (overlay.open && this.trigger() !== trigger) {
        overlay.request(false);
      }
      this.trigger.set(trigger);
      this.positionAnchor = positionAnchor;
      overlay.bindTrigger(trigger);
      overlay.setReturnTarget(returnTarget ?? trigger);
      overlay.setParent(this.view.parent ? this.view.parent() : findOverlayParent(trigger));
      const accepted = overlay.request(true, focus);
      if (!overlay.open && overlay.phase === "hidden") {
        this.release();
      }
      return accepted;
    });
  }

  /** The trigger for an opening that names none. Returns its release. */
  useTrigger(trigger: HTMLElement): () => void {
    this.defaultTrigger = trigger;
    return () => {
      if (this.defaultTrigger === trigger) {
        this.defaultTrigger = undefined;
      }
    };
  }

  /** Keeps a two-way `open` equal to what the overlay accepted. */
  bindOpen(open: ModelSignal<boolean>, focus?: OverlayFocusIntent): void {
    afterRenderEffect(() => {
      const next = open() && !this.view.disabled();
      untracked(() => {
        const trigger = this.trigger() ?? this.defaultTrigger;
        if (next === this.isOpen()) {
          return;
        }
        if (!next) {
          this.close();
        } else if (trigger) {
          this.openFrom(trigger, { focus });
        }
        open.set(this.isOpen());
      });
    });
    afterRenderEffect(() => {
      this.view.placement();
      this.reposition();
    });
  }

  close(focus: OverlayFocusIntent = "return"): boolean {
    return !this.overlayValue || untracked(() => this.overlay.request(false, focus));
  }

  /** Closes at once and without a veto. */
  retire(): void {
    this.overlayValue?.retire();
  }

  /** After a change of the placement or the anchor. */
  reposition(): void {
    const anchor = this.positionAnchor ?? untracked(this.trigger);
    if (this.anchor && anchor) {
      this.anchor.update(anchor, this.view.placement());
    }
  }

  private connect(): Overlay {
    const { view } = this;
    const surface = view.surface();
    const options = view.options?.();
    const overlay = createOverlay(view.id(), undefined, {
      acquireOcclusion: acquireNativeOverlaySurface,
      ...options,
      isValid: (node, trigger) => !this.rendered || (options?.isValid?.(node, trigger) ?? true),
    });
    overlay.bindSurface(surface);
    const on = (type: string, handle: (event: Event) => void) =>
      listen(surface, type, (event) => {
        // The events of nested overlays bubble.
        if (event.target === surface && !this.destroyed) {
          untracked(() => handle(event));
        }
      });
    this.cleanup = [
      overlay.subscribe((open) => {
        if (this.destroyed || open === this.isOpen()) {
          return;
        }
        this.isOpen.set(open);
        view.opened?.(open);
      }),
      on("overlay-show", (event) => this.show(event)),
      on("overlay-hide", (event) => view.beforeHide?.(event)),
      on("overlay-after-show", (event) => view.afterShow?.(event)),
      on("overlay-after-hide", (event) => {
        if (!overlay.open) {
          this.release();
        }
        view.afterHide?.(event);
      }),
    ];
    const disconnect = view.connected?.(overlay);
    if (disconnect) {
      this.cleanup.push(disconnect);
    }
    return overlay;
  }

  private show(event: Event): void {
    if (this.view.disabled()) {
      event.preventDefault();
      return;
    }
    this.view.beforeShow?.(event);
    if (event.defaultPrevented) {
      return;
    }
    // The registry checks and focuses the content right after this event.
    this.mounted.set(true);
    this.changes.detectChanges();
    this.rendered = true;
    const anchor = this.positionAnchor ?? this.trigger();
    if (anchor) {
      const surface = this.view.surface();
      this.anchor ??= createOverlayAnchor(surface, {
        sameRoot: anchor.getRootNode() === surface.getRootNode(),
      });
      this.reposition();
    }
  }

  private release(): void {
    this.rendered = false;
    this.unbindAnchor();
    if (this.view.transient()) {
      this.mounted.set(false);
    }
  }

  private unbindAnchor(): void {
    this.anchor?.dispose();
    this.anchor = undefined;
  }
}
