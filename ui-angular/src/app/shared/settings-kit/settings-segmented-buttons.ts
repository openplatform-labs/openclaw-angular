import { ChangeDetectionStrategy, Component, input, model, output } from "@angular/core";
import { flag } from "../carbon/carbon-element";

export interface SettingsSegmentedButton<T extends string = string> {
  readonly value: T;
  readonly label: string;
  /** Shown instead of the label on a narrow page. */
  readonly compactLabel?: string;
  readonly count?: number | string | null;
  readonly title?: string;
  readonly testId?: string;
  readonly disabled?: boolean;
  /** The accessible name, when it says more than the label. */
  readonly ariaLabel?: string;
}

/**
 * Buttons of which one is pressed, for a filter or another view of the same content:
 *
 *     <app-settings-segmented-buttons [label]="'x.range' | t" [options]="ranges()" [(value)]="range" />
 */
@Component({
  selector: "app-settings-segmented-buttons",
  template: `
    @for (option of options(); track option.value) {
      <button
        type="button"
        [disabled]="disabled() || option.disabled"
        [attr.aria-pressed]="option.value === value()"
        [attr.aria-disabled]="saving() ? 'true' : null"
        [attr.aria-label]="option.ariaLabel ?? (option.compactLabel ? option.label : null)"
        [attr.data-test-id]="option.testId"
        [attr.title]="option.title"
        (click)="choose(option.value)"
      >
        <span [class.full]="option.compactLabel">{{ option.label }}</span>
        @if (option.compactLabel) {
          <span class="compact">{{ option.compactLabel }}</span>
        }
        @if (option.count !== undefined && option.count !== null) {
          <span class="count">{{ option.count }}</span>
        }
      </button>
    }
  `,
  host: {
    "[attr.role]": 'label() ? "group" : null',
    "[attr.aria-label]": "label()",
    "[attr.aria-busy]": 'saving() ? "true" : null',
    "[class.small]": 'size() === "xs"',
  },
  styles: `
    /* The look of cds-content-switcher, which app-hub-tabs shows for views. */
    :host {
      --segment-height: 32px;

      display: inline-flex;
      flex-wrap: wrap;
      box-sizing: border-box;
      max-width: 100%;
      border-radius: var(--field-radius);
      outline: 1px solid var(--cds-border-inverse);
      outline-offset: -1px;

      &:has(button:disabled) {
        outline-color: var(--cds-border-disabled);
      }
    }

    :host(.small) {
      --segment-height: 24px;

      flex-wrap: nowrap;
    }

    button {
      position: relative;
      display: inline-flex;
      flex: 1 1 auto;
      gap: 4px;
      align-items: center;
      justify-content: center;
      min-height: var(--segment-height);
      padding: 0 12px;
      border: 0;
      border-radius: var(--field-radius);
      background: transparent;
      color: var(--cds-text-secondary);
      font-size: var(--cds-body-compact-01-font-size);
      font-weight: var(--cds-body-compact-01-font-weight);
      letter-spacing: var(--cds-body-compact-01-letter-spacing);
      white-space: nowrap;
      transition:
        background var(--duration-fast) var(--ease-out),
        color var(--duration-fast) var(--ease-out);

      &:hover:where(:not(:disabled, [aria-disabled="true"])) {
        background: var(--cds-background-hover);
        color: var(--cds-text-primary);
      }

      &[aria-pressed="true"]:where(:not(:disabled)) {
        background: var(--cds-layer-selected-inverse);
        color: var(--cds-text-inverse);
      }

      &:disabled {
        color: var(--cds-text-disabled);
        cursor: not-allowed;

        &[aria-pressed="true"] {
          background: var(--cds-button-disabled);
        }
      }

      &[aria-disabled="true"] {
        cursor: progress;
      }

      &:focus-visible {
        z-index: 1;
        outline-offset: -2px;
        box-shadow: inset 0 0 0 3px var(--cds-focus-inset);
      }
    }

    button:not([aria-pressed="true"], :hover) + button:not([aria-pressed="true"], :hover)::before {
      position: absolute;
      inset-inline-start: 0;
      width: 1px;
      height: 16px;
      background: var(--cds-border-subtle);
      content: "";
    }

    :host(.small) button {
      padding-inline: 8px;
      font-size: 10px;
    }

    .count {
      font-variant-numeric: tabular-nums;
    }

    .compact {
      display: none;
    }

    @media (pointer: coarse), (max-width: 640px) {
      :host {
        --segment-height: 40px;
      }
    }

    @media (max-width: 640px) {
      .full {
        display: none;
      }

      .compact {
        display: inline;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      button {
        transition: none;
      }
    }

    @media (forced-colors: active) {
      button[aria-pressed="true"]:not(:disabled) {
        background: Highlight;
        color: HighlightText;
        forced-color-adjust: none;
      }

      button[aria-pressed="true"]:disabled {
        outline: 1px solid GrayText;
        outline-offset: -2px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSegmentedButtons<T extends string> {
  readonly value = model.required<T>();
  readonly options = input.required<readonly SettingsSegmentedButton<T>[]>();
  readonly label = input<string>();
  readonly size = input<"xs" | "sm">("sm");
  readonly disabled = input(false, { transform: flag });
  /** Refuses clicks, but keeps the focus. */
  readonly saving = input(false, { transform: flag });
  /** The button that is pressed already was used again. */
  readonly reselect = output<T>();

  protected choose(value: T): void {
    if (this.saving()) return;
    if (value === this.value()) {
      this.reselect.emit(value);
    } else {
      this.value.set(value);
    }
  }
}
