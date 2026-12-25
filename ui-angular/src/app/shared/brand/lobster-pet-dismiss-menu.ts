import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from "@angular/core";
import { createOverlayAnchor } from "@ui/components/overlay-anchor.ts";
import { createOverlay } from "@ui/components/overlay-lifecycle.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { acquireNativeOverlaySurface } from "@ui/lib/native-overlay-occlusion.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";

let instances = 0;

/**
 * The menu of the pet, at the place of a right click. It opens when it is created. The overlay of
 * ui/src closes it on Escape, on a press elsewhere and when the focus leaves, and gives the focus
 * back to the element that had it.
 */
@Component({
  selector: "openclaw-lobster-pet-dismiss-menu",
  imports: [TranslatePipe],
  template: `
    @let label = "quickSettings.appearance.lobsterVisits" | t;
    <div
      class="lobster-pet-dismiss-menu__position"
      [style.--lobster-pet-menu-x.px]="position().x"
      [style.--lobster-pet-menu-y.px]="position().y"
    >
      <div class="lobster-pet-dismiss-menu">
        <button
          #trigger
          type="button"
          class="oc-menu-trigger lobster-pet-dismiss-menu__trigger"
          tabindex="-1"
          aria-hidden="true"
          aria-haspopup="menu"
          [attr.aria-controls]="id"
          [attr.aria-label]="label"
        ></button>
        <div
          #surface
          class="oc-overlay oc-menu lobster-pet-dismiss-menu__panel"
          popover="manual"
          role="menu"
          data-phase="hidden"
          [id]="id"
          [attr.aria-label]="label"
          (keydown)="navigate($event)"
        >
          @for (item of items; track item.id) {
            <button
              type="button"
              role="menuitem"
              tabindex="-1"
              class="oc-menu-item"
              [attr.data-value]="item.id"
              (click)="choose(item.permanently)"
              (pointermove)="focusRow($event)"
            >
              {{ item.label | t }}
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: contents;
    }

    .oc-menu {
      position: fixed;
      position-area: top span-right;
      position-try-fallbacks:
        flip-block,
        flip-inline,
        flip-block flip-inline;
      inset: auto;
      z-index: var(--z-dropdown);
      box-sizing: border-box;
      width: max-content;
      min-width: min(220px, calc(100dvw - 16px));
      max-width: calc(100dvw - 16px);
      margin: 0;
      padding: var(--menu-padding);
      border: 0;
      border-radius: var(--menu-radius);
      background: var(--menu-surface);
      box-shadow: var(--menu-shadow);
      backdrop-filter: var(--menu-backdrop);
      color: var(--text);
      font-size: calc(13px * var(--control-ui-text-scale));
      line-height: calc(1.25 / 0.875);
      text-align: start;
      pointer-events: auto;
      user-select: none;
      transform-origin: left bottom;

      &:dir(rtl) {
        position-area: top span-left;
        transform-origin: right bottom;
      }

      &:not(:popover-open) {
        display: none;
      }

      &[data-phase="opening"] {
        animation: lobster-pet-menu-enter var(--menu-enter-duration) var(--overlay-ease-enter);
      }

      &[data-phase="closing"] {
        animation: lobster-pet-menu-exit var(--menu-exit-duration) var(--overlay-ease-exit) forwards;
      }
    }

    .oc-menu-item {
      display: flex;
      align-items: center;
      width: 100%;
      min-height: var(--menu-item-height);
      padding: 4px 8px;
      border: 0;
      border-radius: var(--menu-item-radius);
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: start;

      & + & {
        margin-block-start: var(--menu-item-gap);
      }

      &:is(:hover, :focus) {
        background: var(--surface-hover);
      }
    }

    @keyframes lobster-pet-menu-enter {
      from {
        opacity: 0;
        scale: 0.95;
      }
    }

    @keyframes lobster-pet-menu-exit {
      to {
        opacity: 0;
        scale: 0.95;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .oc-menu[data-phase] {
        animation: none;
      }
    }

    @media (forced-colors: active) {
      .oc-menu {
        border: 1px solid CanvasText;
        background: Canvas;
        box-shadow: none;
        backdrop-filter: none;
      }

      .oc-menu-item:is(:hover, :focus) {
        outline: 2px solid Highlight;
        outline-offset: -2px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LobsterPetDismissMenu {
  /** In the coordinates of the window. */
  readonly position = input.required<{ x: number; y: number }>();
  /** True for "don't show again". */
  readonly dismissed = output<boolean>();
  /** The menu is gone, whatever closed it. */
  readonly closed = output<void>();

  protected readonly id = `lobster-pet-dismiss-menu-${(instances += 1)}`;
  protected readonly items = [
    { id: "dismiss", label: "common.dismiss", permanently: false },
    {
      id: "dismiss-permanently",
      label: "common.dismissAndDontShowAgain",
      permanently: true,
    },
  ];
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>("trigger");
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");
  private readonly overlay = createOverlay(this.id, undefined, {
    exclusiveGroup: "menu",
    acquireOcclusion: acquireNativeOverlaySurface,
    onInitialFocus: () => this.rows()[0]?.focus({ preventScroll: true }),
  });
  private typed = "";
  private typedAt = 0;

  constructor() {
    const releases: (() => void)[] = [];
    let destroyed = false;
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      releases.forEach((release) => release());
    });
    afterNextRender(() => {
      const trigger = this.trigger().nativeElement;
      const surface = this.surface().nativeElement;
      const focused = document.activeElement;
      const anchor = createOverlayAnchor(surface, { sameRoot: true });
      anchor.update(trigger, "top-start");
      this.overlay.bindTrigger(trigger);
      this.overlay.bindSurface(surface);
      releases.push(
        listen(surface, "overlay-after-hide", () => this.closed.emit()),
        // The overlay returns the focus to the trigger, which nobody can see.
        listen(trigger, "focus", () => {
          if (focused instanceof HTMLElement && focused.isConnected) {
            focused.focus({ preventScroll: true });
          }
        }),
        () => this.overlay.dispose(),
        () => anchor.dispose(),
      );
      if (!this.overlay.request(true, "first") && !destroyed) {
        this.closed.emit();
      }
    });
  }

  protected choose(permanently: boolean): void {
    if (this.overlay.request(false, "return")) {
      this.dismissed.emit(permanently);
    }
  }

  protected focusRow(event: PointerEvent): void {
    const row = event.currentTarget as HTMLElement;
    if (event.pointerType !== "touch" && document.activeElement !== row) {
      row.focus({ preventScroll: true });
    }
  }

  protected navigate(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) {
      return;
    }
    if (event.key === "Tab") {
      this.overlay.request(false, "return");
      return;
    }
    const next = this.rowFor(event);
    if (next) {
      event.preventDefault();
      event.stopPropagation();
      next.focus({ preventScroll: true });
    }
  }

  private rows(): HTMLElement[] {
    return [...this.surface().nativeElement.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  }

  private rowFor(event: KeyboardEvent): HTMLElement | undefined {
    const rows = this.rows();
    const current = rows.indexOf(document.activeElement as HTMLElement);
    switch (event.key) {
      case "ArrowDown":
        return rows[(current + 1) % rows.length];
      case "ArrowUp":
        return rows.at(current <= 0 ? -1 : current - 1);
      case "Home":
        return rows[0];
      case "End":
        return rows.at(-1);
      default:
        return this.typeahead(event, rows, current);
    }
  }

  private typeahead(
    event: KeyboardEvent,
    rows: HTMLElement[],
    current: number,
  ): HTMLElement | undefined {
    if (
      event.key.length !== 1 ||
      event.key === " " ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return undefined;
    }
    const now = Date.now();
    this.typed = now - this.typedAt < 350 ? this.typed + event.key : event.key;
    this.typedAt = now;
    const wanted = this.typed.toLocaleLowerCase();
    // One letter goes on to the next match; more letters may stay on the current one.
    const start = wanted.length === 1 ? current + 1 : Math.max(current, 0);
    return [...rows.slice(start), ...rows.slice(0, start)].find((row) =>
      row.textContent.trim().toLocaleLowerCase().startsWith(wanted),
    );
  }
}
