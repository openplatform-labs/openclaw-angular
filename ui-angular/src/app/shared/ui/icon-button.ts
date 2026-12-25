import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { IconData } from "@ui/components/icon-data-types.ts";
import { flag } from "../carbon/carbon-element";
import { IconDirective, type CarbonIcon } from "../carbon/icon.directive";

export type IconButtonSize = 28 | 32 | 36;

/**
 * An icon-only button on a native `<button>`, so that every ARIA attribute, `disabled` and a
 * directive on the tag work as usual:
 *
 *     <button appIconButton [label]="'common.close' | t" [icon]="close" (click)="close()"></button>
 *
 * Without `icon` the content is drawn, in the size that it has or takes from
 * `var(--icon-button-glyph-size)`. The label is the accessible name and, unless `tooltip` is another
 * text or `false`, the tooltip.
 */
@Component({
  selector: "button[appIconButton]",
  imports: [IconDirective],
  template: `
    @if (icon(); as icon) {
      <svg [appIcon]="icon"></svg>
    } @else {
      <ng-content />
    }
  `,
  host: {
    type: "button",
    "[attr.aria-label]": "label()",
    "[attr.aria-pressed]": "pressed()",
    "[attr.aria-busy]": 'busy() ? "true" : null',
    "[attr.title]": "title()",
    "[attr.data-size]": "size()",
    "[attr.data-glyph]": "glyph()",
  },
  styles: `
    :host {
      --icon-button-size: 32px;
      --icon-button-glyph-size: var(--icon-button-glyph, var(--chrome-icon-size));
      --icon-button-glyph-stroke: var(--icon-button-stroke, var(--chrome-icon-stroke));

      display: inline-grid;
      flex: 0 0 auto;
      place-items: center;
      width: var(--icon-button-size);
      min-width: var(--icon-button-size);
      height: var(--icon-button-size);
      min-height: var(--icon-button-size);
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--icon-button-radius, var(--radius-full));
      background: transparent;
      color: var(--icon-button-color, var(--muted));
      line-height: 0;
      transition:
        background var(--duration-fast) var(--ease-out),
        color var(--duration-fast) var(--ease-out);

      &[data-size="28"] {
        --icon-button-size: 28px;
      }

      &[data-size="36"] {
        --icon-button-size: 36px;
      }

      &[data-glyph="row"] {
        --icon-button-glyph-size: var(--list-row-icon-size);
        --icon-button-glyph-stroke: var(--list-row-icon-stroke);
      }

      &:hover:where(:not(:disabled, [aria-disabled="true"])),
      &[aria-haspopup][aria-expanded="true"] {
        background: var(--cds-background-hover);
        color: var(--cds-icon-primary);
      }

      &[aria-pressed="true"] {
        background: var(--cds-background-selected);
        color: var(--icon-active);
      }

      &[aria-pressed="true"]:hover:where(:not(:disabled, [aria-disabled="true"])) {
        background: var(--cds-background-selected-hover);
      }

      &:active:where(:not(:disabled, [aria-disabled="true"])) {
        background: var(--cds-background-active);
      }

      &:disabled:where(:not([aria-busy="true"])),
      &[aria-disabled="true"] {
        color: var(--cds-icon-disabled);
        cursor: default;
      }

      &[aria-busy="true"]:disabled {
        cursor: progress;
      }
    }

    svg {
      display: block;
      width: var(--icon-button-glyph-size);
      height: var(--icon-button-glyph-size);
      stroke-width: var(--icon-button-glyph-stroke);
    }

    @media (prefers-reduced-motion: reduce) {
      :host {
        transition: none;
      }
    }

    @media (forced-colors: active) {
      :host([aria-pressed="true"]) {
        background: Highlight;
        color: HighlightText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IconButton {
  readonly label = input.required<string>();
  readonly icon = input<CarbonIcon | IconData>();
  /** Set it, also to `false`, to make this a toggle button. */
  readonly pressed = input<boolean>();
  readonly busy = input(false, { transform: flag });
  readonly size = input<IconButtonSize>(32);
  /** `row` is the slightly larger, lighter icon of list rows. */
  readonly glyph = input<"chrome" | "row">("chrome");
  readonly tooltip = input<string | false>();

  protected readonly title = computed(() => {
    const tooltip = this.tooltip();
    return tooltip === false ? null : tooltip || this.label();
  });
}
