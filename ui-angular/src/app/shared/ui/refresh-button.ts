import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  viewChild,
} from "@angular/core";
import renew from "@carbon/icons/es/renew/16.js";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";
import { IconButton } from "./icon-button";

/** `<app-refresh-button [label]="…" [busy]="loading()" (refresh)="reload()" />` */
@Component({
  selector: "app-refresh-button",
  imports: [IconButton, IconDirective],
  template: `
    <button
      #button
      appIconButton
      [label]="label()"
      [tooltip]="tooltip() || false"
      [busy]="busy()"
      [disabled]="busy() || disabled()"
      (click)="refresh.emit()"
    >
      <svg [appIcon]="icon" [class.turning]="busy()"></svg>
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }

    svg {
      width: var(--icon-button-glyph-size);
      height: var(--icon-button-glyph-size);
    }

    .turning {
      animation: app-refresh-turn 0.9s linear infinite;
    }

    @keyframes app-refresh-turn {
      to {
        rotate: 360deg;
      }
    }

    @media (pointer: coarse), (max-width: 640px) {
      button {
        --icon-button-size: 36px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      svg {
        width: var(--icon-button-glyph-size);
        height: var(--icon-button-glyph-size);
      }

      .turning {
        animation: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RefreshButton {
  /** Names what is refreshed. */
  readonly label = input.required<string>();
  /** Turns the icon and refuses another click, without a change in size. */
  readonly busy = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly tooltip = input<string>();
  readonly refresh = output();
  protected readonly icon = renew;
  private readonly button = viewChild.required("button", {
    read: ElementRef<HTMLButtonElement>,
  });

  constructor() {
    const injector = inject(Injector);
    let focused = false;
    effect(() => {
      if (this.busy()) {
        focused ||= document.activeElement === this.button().nativeElement;
      } else if (focused) {
        focused = false;
        afterNextRender(() => this.takeFocusBack(), { injector });
      }
    });
  }

  /** The browser takes the focus from a button that is disabled while it works. */
  private takeFocusBack(): void {
    const { activeElement, body } = document;
    if (!activeElement || activeElement === body) {
      this.button().nativeElement.focus({ preventScroll: true });
    }
  }
}
