import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { IconDirective } from "../../../shared/carbon/icon.directive";

/** An active filter with a button that removes it. The content says which one. */
@Component({
  selector: "app-usage-chip",
  imports: [IconDirective],
  template: `
    <ng-content />
    <button
      type="button"
      class="usage-filter-chip__remove"
      [attr.aria-label]="removeLabel()"
      (click)="remove.emit()"
    >
      <svg [appIcon]="close"></svg>
    </button>
  `,
  host: { class: "usage-filter-chip" },
  styles: `
    /* From .usage-filter-chip in ui/src/styles/usage.css. */
    :host {
      display: inline-flex;
      align-items: center;
      min-width: 0;
      max-width: 100%;
      height: 28px;
      padding-inline: 10px 1px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg-elevated);
      color: var(--text);
      font-size: var(--control-ui-text-xs);
      font-variant-numeric: tabular-nums;
    }

    :host(.usage-filter-chip--field) {
      padding-inline-start: 0;
    }

    :host(.usage-filter-chip--field:hover) {
      background: var(--bg-hover);
    }

    button {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 24px;
      height: 24px;
      margin-inline-start: 2px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--muted);
      cursor: var(--cursor-action);

      &:hover {
        background: var(--surface-hover);
        color: var(--text);
      }
    }

    svg {
      width: 14px;
      height: 14px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterChip {
  readonly removeLabel = input.required<string>();
  readonly remove = output();
  protected readonly close = close;
}
