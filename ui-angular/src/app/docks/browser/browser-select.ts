import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { BROWSER_PANEL, type BrowserController } from "./browser-panel";

/**
 * The options of a list on the page, which its picture cannot show: a list of this document where
 * the person clicked. A click beside it, Escape or another focus leaves the page as it is.
 */
@Component({
  selector: "app-browser-select",
  imports: [TranslatePipe],
  template: `
    @let shown = menu();
    <div class="bp-select-layer" (mousedown)="keepFocus($event)" (click)="leave($event)">
      <select
        #list
        class="bp-select-list"
        [attr.aria-label]="'browser.chooseOption' | t"
        [size]="rows()"
        [style.--bp-select-x]="shown.x * 100 + '%'"
        [style.--bp-select-y]="shown.y * 100 + '%'"
        (touchend)="touchEnd($event)"
        (click)="click($event, list)"
        (blur)="panel.browser().selectMenu?.dismiss()"
        (keydown)="keydown($event, list)"
      >
        @for (option of shown.options; track option.index) {
          <option
            [value]="option.index"
            [disabled]="option.disabled"
            [selected]="option.selected"
            >{{ option.group ? option.group + " — " + option.label : option.label }}</option
          >
        }
      </select>
    </div>
  `,
  styles: `
    :host {
      display: contents;
    }

    .bp-select-layer {
      position: absolute;
      z-index: 3;
      inset: 0;
    }

    .bp-select-list {
      position: absolute;
      top: clamp(0px, var(--bp-select-y), max(0px, 100% - 12rem));
      left: clamp(0px, var(--bp-select-x), max(0px, 100% - 16rem));
      box-sizing: border-box;
      width: min(16rem, 100%);
      max-height: min(12rem, 100%);
      padding: 4px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--bg);
      color: var(--text);
      font: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserSelect {
  readonly menu = input.required<NonNullable<BrowserController["selectMenu"]>>();

  protected readonly panel = inject(BROWSER_PANEL);
  private readonly list = viewChild.required<ElementRef<HTMLSelectElement>>("list");

  constructor() {
    afterNextRender(() => this.list().nativeElement.focus({ preventScroll: true }));
  }

  protected rows(): number {
    return Math.max(2, Math.min(8, this.menu().options.length));
  }

  protected keepFocus(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      event.preventDefault();
    }
  }

  protected leave(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.finish(null);
    }
  }

  protected touchEnd(event: TouchEvent): void {
    const option = event.target;
    const touch = event.changedTouches[0];
    if (
      event.cancelable &&
      event.touches.length === 0 &&
      touch &&
      option instanceof HTMLOptionElement &&
      option === option.ownerDocument.elementFromPoint(touch.clientX, touch.clientY)
    ) {
      event.preventDefault();
      if (!option.disabled) {
        this.finish(option);
      }
    }
  }

  protected click(event: MouseEvent, list: HTMLSelectElement): void {
    const option = list.selectedOptions[0];
    const { target } = event;
    if (
      option &&
      !option.disabled &&
      !(target instanceof HTMLOptionElement && target.disabled)
    ) {
      this.finish(option);
    }
  }

  protected keydown(event: KeyboardEvent, list: HTMLSelectElement): void {
    event.stopPropagation();
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      const option = list.selectedOptions[0];
      this.finish(event.key === "Enter" && option && !option.disabled ? option : null);
    }
  }

  private finish(option: HTMLOptionElement | null): void {
    this.panel.browser().input.finishSelect(option ? Number(option.value) : null);
  }
}
