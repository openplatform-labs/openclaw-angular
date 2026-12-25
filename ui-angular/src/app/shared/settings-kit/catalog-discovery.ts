import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { CdsButton } from "../carbon/elements/button";
import { IconDirective } from "../carbon/icon.directive";
import type { CarbonIcon, IconData } from "../ui/icons";
import { ScrollStateDirective } from "../ui/scroll-state";

/**
 * Filters above a catalog, which scroll sideways on a narrow page. For the search above them use
 * `<app-search-field size="lg">`.
 *
 *     <app-catalog-chips [label]="'x.categories' | t">
 *       <button appCatalogChip [active]="category() === 'all'" (click)="show('all')">…</button>
 *     </app-catalog-chips>
 */
@Component({
  selector: "app-catalog-chips",
  imports: [ScrollStateDirective],
  template: `<div role="group" appScrollState="horizontal" [attr.aria-label]="label()">
    <ng-content />
  </div>`,
  host: { class: "catalog-chips" },
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    div {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1);
    }

    @media (max-width: 640px) {
      div {
        --start: black;
        --end: black;

        flex-wrap: nowrap;
        overflow-x: auto;
        padding: 3px;
        scroll-padding-inline: 32px;
        scrollbar-width: none;
        mask-image: linear-gradient(
          to right,
          var(--start),
          black 32px,
          black calc(100% - 32px),
          var(--end)
        );

        &[data-scrollable]:not([data-at-start]) {
          --start: transparent;
        }

        &[data-scrollable]:not([data-at-end]) {
          --end: transparent;
        }

        &:dir(rtl)[data-scrollable] {
          --start: black;
          --end: black;

          &:not([data-at-start]) {
            --end: transparent;
          }

          &:not([data-at-end]) {
            --start: transparent;
          }
        }
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogChips {
  readonly label = input.required<string>();
}

/** One filter that is on or off. */
@Component({
  selector: "button[appCatalogChip]",
  imports: [IconDirective],
  template: `
    @if (icon(); as icon) {
      <svg [appIcon]="icon"></svg>
    }
    <ng-content />
  `,
  host: { type: "button", "[attr.aria-pressed]": "active()" },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      gap: 7px;
      align-items: center;
      min-height: 32px;
      padding: 0 12px;
      border: 1px solid transparent;
      border-radius: var(--radius-full);
      background: transparent;
      color: var(--cds-text-secondary);
      font-size: 13px;
      font-weight: 500;
      white-space: nowrap;
      transition:
        background var(--duration-fast) var(--ease-out),
        color var(--duration-fast) var(--ease-out);

      &:hover:where(:not(:disabled)) {
        background: var(--cds-background-hover);
        color: var(--cds-text-primary);
      }

      &[aria-pressed="true"] {
        border-color: var(--cds-border-strong);
        background: var(--cds-background-selected);
        color: var(--cds-text-primary);
      }

      &:disabled {
        color: var(--cds-text-disabled);
        cursor: not-allowed;
      }
    }

    svg {
      flex: none;
      width: 16px;
      height: 16px;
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
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogChip {
  readonly active = input.required<boolean, unknown>({ transform: booleanAttribute });
  readonly icon = input<CarbonIcon | IconData>();
}

/**
 * A part of a catalog under its own heading:
 *
 *     <app-catalog-section section="featured" [heading]="'x.featured' | t"
 *       [viewAllLabel]="'x.viewAll' | t" (viewAll)="show('featured')">…</app-catalog-section>
 */
@Component({
  selector: "app-catalog-section",
  imports: [CdsButton],
  template: `
    <header>
      <h2>{{ heading() }}</h2>
      @if (viewAllLabel(); as label) {
        <cds-button size="sm" kind="ghost" (click)="viewAll.emit()">{{ label }}</cds-button>
      }
    </header>
    <ng-content />
  `,
  host: {
    class: "catalog-section",
    "[attr.data-catalog-section]": "section()",
    "[class.deferred]": "viewAllLabel() && !eager()",
  },
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      min-width: 0;
    }

    /* Not drawn before it comes near the window. The browser remembers its height. */
    :host(.deferred) {
      content-visibility: auto;
      contain-intrinsic-block-size: auto 280px;
    }

    header {
      display: flex;
      gap: var(--space-3);
      align-items: center;
      justify-content: space-between;
      min-height: 32px;
    }

    /* The word ends close to the end of the column, with room for the focus ring. */
    cds-button::part(button) {
      padding-inline: var(--space-2);
    }

    h2 {
      min-width: 0;
      margin: 0;
      color: var(--text-strong);
      font-size: var(--control-ui-text-lg);
      font-weight: 650;
      letter-spacing: -0.01em;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogSection {
  /** Names the section in the page, to scroll back to it. */
  readonly section = input.required<string>();
  readonly heading = input.required<string>();
  /** Without it there is no button. */
  readonly viewAllLabel = input<string | null>();
  /** For the sections that are in view first: draws them at once. */
  readonly eager = input(false, { transform: booleanAttribute });
  readonly viewAll = output<void>();
}
