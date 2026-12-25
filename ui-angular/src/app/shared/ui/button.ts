import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";
import type { CarbonIcon, IconData } from "./icons";
import { Spinner } from "./spinner";

/**
 * The look of `cds-button` on a native `<button>`. For the code that must not load Carbon: the
 * shell, and an error message about a part that could not be loaded. Pages use `cds-button`.
 *
 *     <button appButton kind="ghost" [busy]="saving()" (click)="save()">{{ "x.save" | t }}</button>
 */
@Component({
  selector: "button[appButton], a[appButton]",
  imports: [IconDirective, Spinner],
  template: `
    <span class="content">
      @if (icon(); as icon) {
        <svg [appIcon]="icon"></svg>
      }
      <ng-content />
    </span>
    @if (busy()) {
      <app-spinner [size]="16" />
    }
  `,
  host: {
    "[attr.data-kind]": "kind()",
    "[attr.data-size]": "size()",
    "[attr.aria-busy]": 'busy() ? "true" : null',
  },
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      max-width: 100%;
      min-height: 32px;
      padding: 4px calc(1rem - 1px);
      border: 1px solid transparent;
      border-radius: var(--radius-full);
      font-size: var(--cds-body-compact-01-font-size);
      line-height: var(--cds-body-compact-01-line-height);
      letter-spacing: var(--cds-body-compact-01-letter-spacing);
      text-align: center;
      text-decoration: none;
      transition: background var(--duration-fast) var(--ease-out);

      &[data-size="md"] {
        min-height: 40px;
        padding-inline: calc(1.25rem - 1px);
      }

      &[data-kind="primary"] {
        background: var(--cds-button-primary);
        color: var(--primary-foreground);

        &:hover:where(:not(:disabled)) {
          background: var(--cds-button-primary-hover);
        }

        &:active:where(:not(:disabled)) {
          background: var(--cds-button-primary-active);
        }
      }

      &[data-kind="secondary"] {
        background: var(--cds-button-secondary);
        color: var(--cds-text-on-color);

        &:hover:where(:not(:disabled)) {
          background: var(--cds-button-secondary-hover);
        }

        &:active:where(:not(:disabled)) {
          background: var(--cds-button-secondary-active);
        }
      }

      &[data-kind="tertiary"] {
        border-color: var(--cds-button-tertiary);
        background: transparent;
        color: var(--cds-button-tertiary);

        &:hover:where(:not(:disabled)) {
          background: var(--cds-button-tertiary-hover);
          color: var(--cds-text-inverse);
        }

        &:active:where(:not(:disabled)) {
          background: var(--cds-button-tertiary-active);
          color: var(--cds-text-inverse);
        }
      }

      &[data-kind="ghost"] {
        background: transparent;
        color: var(--cds-link-primary);

        &:hover:where(:not(:disabled)) {
          background: var(--cds-background-hover);
          color: var(--cds-link-primary-hover);
        }

        &:active:where(:not(:disabled)) {
          background: var(--cds-background-active);
        }
      }

      &[data-kind="danger"] {
        background: var(--cds-button-danger-primary);
        color: var(--destructive-foreground);

        &:hover:where(:not(:disabled)) {
          background: var(--cds-button-danger-hover);
        }

        &:active:where(:not(:disabled)) {
          background: var(--cds-button-danger-active);
        }
      }

      &:disabled {
        border-color: transparent;
        background: var(--cds-button-disabled);
        color: var(--cds-text-on-color-disabled);
        cursor: not-allowed;

        &:is([data-kind="tertiary"], [data-kind="ghost"]) {
          background: transparent;
          color: var(--cds-text-disabled);
        }

        &[data-kind="tertiary"] {
          border-color: var(--cds-button-disabled);
        }
      }

      &[aria-busy="true"] {
        cursor: progress;
      }
    }

    .content {
      display: inline-flex;
      gap: var(--space-2);
      align-items: center;
      min-width: 0;
      overflow-wrap: break-word;
    }

    svg {
      flex: none;
      width: 16px;
      height: 16px;
    }

    /* The text keeps its place, so that the button does not change its size. */
    :host([aria-busy="true"]) .content {
      opacity: 0;
    }

    app-spinner {
      position: absolute;
    }

    @media (prefers-reduced-motion: reduce) {
      :host {
        transition: none;
      }
    }

    @media (forced-colors: active) {
      :host {
        border-color: ButtonBorder;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Button {
  readonly kind = input<"primary" | "secondary" | "tertiary" | "ghost" | "danger">("primary");
  readonly size = input<"sm" | "md">("sm");
  readonly icon = input<CarbonIcon | IconData>();
  /** Shows a spinner and refuses clicks, but keeps the focus. */
  readonly busy = input(false, { transform: flag });

  constructor() {
    // While capturing, so that it comes before the owner's `(click)` and before a submit.
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      "click",
      (event) => {
        if (!this.busy()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      { capture: true },
    );
  }
}
