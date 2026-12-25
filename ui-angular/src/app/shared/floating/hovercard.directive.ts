import {
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  type EmbeddedViewRef,
  inject,
  input,
  output,
  type TemplateRef,
  untracked,
  ViewContainerRef,
} from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";
import { observeResize } from "@ui/lib/reactive/observers.ts";
import { createPortaledHovercard, createPortaledHovercardOwner } from "./portaled-hovercard";

export interface HovercardOptions {
  readonly placement?: "horizontal" | "vertical";
  /** How long the mouse rests on the trigger first. */
  readonly delay?: number;
  /** A click opens the card as well, and it then stays until it is closed on purpose. */
  readonly openOnClick?: boolean;
  /** For the size and padding of the card. */
  readonly class?: string;
}

export type HovercardContext = { readonly $implicit: { close(): void } };

const DELAY_MS = 250;
/** Between neighbouring triggers the next card comes almost at once. */
const NEXT_DELAY_MS = 80;
const NEXT_WITHIN_MS = 300;
const EXIT_MS = 100;

let active: Hovercard | undefined;
let lastOpen = -Infinity;
let instances = 0;

/**
 * A card with details of a link or a person, shown while the mouse or the focus is on its trigger:
 *
 *     <a href="..." [appHovercard]="card" [appHovercardLabel]="name">...</a>
 *     <ng-template #card>...</ng-template>
 *
 * The mouse can move into the card and Tab leads into it, so it can hold links and buttons. The
 * content is created when the card opens; load its data on `appHovercardOpened`.
 */
@Directive({
  selector: "[appHovercard]",
  host: {
    "(pointerenter)": "pointerEnter($event)",
    "(pointerleave)": "pointerLeave($event)",
    "(focusin)": "focusIn($event)",
    "(focusout)": "focusOut($event)",
    "(keydown)": "keydown($event)",
    "(click)": "click()",
  },
  exportAs: "appHovercard",
})
export class Hovercard {
  /** Without content the trigger has no card. */
  readonly content = input.required<TemplateRef<HovercardContext> | null | undefined>({
    alias: "appHovercard",
  });
  /** The accessible name of the card. */
  readonly label = input.required<string>({ alias: "appHovercardLabel" });
  readonly options = input<HovercardOptions>({}, { alias: "appHovercardOptions" });
  readonly opened = output<void>({ alias: "appHovercardOpened" });
  readonly closed = output<void>({ alias: "appHovercardClosed" });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly container = inject(ViewContainerRef);
  private readonly portal = createPortaledHovercardOwner(() => this.close());
  private view: EmbeddedViewRef<HovercardContext> | undefined;
  private stops: (() => void)[] = [];
  private destroyed = false;

  constructor() {
    effect(() => {
      if (!this.content()) {
        untracked(() => this.close());
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.close();
    });
  }

  close(): void {
    const wasOpen = this.view !== undefined;
    this.view = undefined;
    this.stops.splice(0).forEach((stop) => stop());
    this.portal.reset(this.destroyed ? 0 : EXIT_MS);
    if (active === this) {
      active = undefined;
    }
    if (wasOpen) {
      lastOpen = performance.now();
      if (!this.destroyed) {
        this.closed.emit();
      }
    }
  }

  protected pointerEnter(event: PointerEvent): void {
    if (
      event.pointerType === "touch" ||
      !this.content() ||
      (active !== this && active?.portal.explicitHold)
    ) {
      return;
    }
    const previous = active === this ? undefined : active;
    const enter = () => {
      previous?.portal.scheduleClose();
      this.portal.pointerInside = true;
      this.portal.clearClose();
      if (!this.view) {
        const soon = previous || performance.now() - lastOpen < NEXT_WITHIN_MS;
        const delay = this.options().delay ?? DELAY_MS;
        this.portal.scheduleOpen(
          soon ? Math.min(NEXT_DELAY_MS, delay) : delay,
          () => this.show(),
          this.element,
        );
      }
    };
    if (!previous?.portal.deferPointerSwitch(event, this.element, enter)) {
      enter();
    }
  }

  protected pointerLeave(event: PointerEvent): void {
    if (event.pointerType !== "touch") {
      this.portal.schedulePointerExit(event);
    }
  }

  protected focusIn(event: FocusEvent): void {
    const keyboard = event.target instanceof Element && event.target.matches(":focus-visible");
    if (keyboard && !this.portal.restoringFocus && this.content()) {
      this.portal.focusInside = true;
      this.portal.clearClose();
      this.show();
    }
  }

  protected focusOut(event: FocusEvent): void {
    if (!(event.relatedTarget instanceof Node && this.element.contains(event.relatedTarget))) {
      this.portal.focusInside = false;
      this.portal.scheduleClose();
    }
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.key === "Tab" && this.view) {
      this.portal.handleTriggerKeyDown(event);
    }
  }

  protected click(): void {
    if (!this.options().openOnClick || !this.content()) {
      return;
    }
    if (this.view && this.portal.explicitHold) {
      this.close();
      return;
    }
    this.show();
    this.portal.explicitHold = true;
  }

  private show(): void {
    const template = this.content();
    if (this.view || !template) {
      return;
    }
    if (active !== this) {
      active?.close();
    }
    active = this;
    const { class: className = "app-hovercard", placement = "vertical" } = this.options();
    const card = createPortaledHovercard(`app-hovercard-${(instances += 1)}`, className);
    card.setAttribute("aria-label", this.label());
    const view = this.container.createEmbeddedView(template, {
      $implicit: { close: () => this.close() },
    });
    this.view = view;
    view.detectChanges();
    card.append(...(view.rootNodes as Node[]));
    this.portal.markTrigger(this.element);
    this.portal.mount(this.element, card, placement, true, () => view.destroy());
    if (!this.portal.card) {
      this.view = undefined;
      return;
    }
    this.stops = [
      listen(card, "pointerleave", () => this.portal.handleCardPointerLeave()),
      // Also while the focus is elsewhere, and before a dialog below hears of it.
      listen(window, "keydown", (event) => this.portal.handleEscape(event), true),
      observeResize([card], () => this.portal.position()),
      listen(document, "pointerdown", (event) => this.pressOutside(event, card), true),
    ];
    this.opened.emit();
  }

  private pressOutside(event: PointerEvent, card: HTMLElement): void {
    const path = event.composedPath();
    if (!path.includes(card) && !path.includes(this.element)) {
      this.close();
    }
  }
}
