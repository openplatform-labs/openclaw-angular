import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SessionOwnerChip } from "../../../shared/identity/session-owner-chip";
import { HeaderSearch, HeaderSearchField } from "../../../shared/ui/header-search";
import { ImeField, isPlainEnter } from "./ime";
import type { ValuePicker } from "./value-picker.model";
import type { ValueOption } from "./value-rows";

/** Search and "Clear" or "Select all" at the top of the list. */
@Component({
  selector: "app-usage-picker-search",
  imports: [HeaderSearch, HeaderSearchField, ImeField, TranslatePipe],
  template: `
    <app-header-search
      initialFocus="menu"
      [label]="picker().field.searchLabel()"
      [query]="picker().query()"
      (queryChange)="picker().query.set($event)"
    >
      <input appHeaderSearchField appUsageImeField data-form-control (keydown)="keydown($event)" />
    </app-header-search>
    @if (picker().field.selected().length > 0) {
      <button type="button" data-form-control class="action" (click)="picker().field.clear()">
        {{ "usage.filters.clear" | t }}
      </button>
    } @else if (picker().field.addAll && picker().values().length > 0) {
      <button
        type="button"
        data-form-control
        class="action"
        (click)="picker().field.addAll?.(picker().values())"
      >
        {{ "usage.filters.selectAll" | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
      align-items: center;
      height: 40px;
      padding-inline: 4px 8px;
      border-block-end: 1px solid var(--border);
    }

    app-header-search {
      flex: 1;
      min-width: 0;
      margin: 0;
      padding-block: 0;
    }

    /* The whole row has the line that shows the focus. */
    app-header-search,
    app-header-search.focused {
      border: 0;
      box-shadow: none;
    }

    :host:has(input:focus-visible) {
      border-block-end-color: var(--ring);
      box-shadow: 0 1px 0 var(--ring);
    }

    .action {
      flex: none;
      min-height: 24px;
      padding: 2px 6px;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      cursor: var(--cursor-action);

      &:hover {
        background: var(--surface-hover);
        color: var(--text);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PickerSearch {
  readonly picker = input.required<ValuePicker>();

  protected keydown(event: KeyboardEvent): void {
    if (event.key !== "Enter") {
      return;
    }
    // Enter that belongs to an input method is not for the menu either.
    event.stopPropagation();
    if (isPlainEnter(event) && this.picker().chooseFirst()) {
      event.preventDefault();
    }
  }
}

@Component({
  selector: "app-usage-value-label",
  imports: [SessionOwnerChip],
  template: `
    @if (option().owner; as owner) {
      <openclaw-session-owner-chip [owner]="owner" size="row" />
    }
    <span class="name">{{ option().label }}</span>
    @if (option().secondary; as secondary) {
      <span class="secondary">{{ secondary }}</span>
    }
  `,
  styles: `
    :host {
      display: flex;
      gap: 6px;
      align-items: center;
      min-width: 0;
    }

    .name,
    .secondary {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .secondary {
      color: var(--text-tertiary);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ValueLabel {
  readonly option = input.required<ValueOption>();
}

@Component({
  selector: "app-usage-picker-empty",
  imports: [TranslatePipe],
  template: `{{ "usage.filters.noMatches" | t: params() }}`,
  host: { class: "usage-value-picker__empty", role: "status" },
  styles: `
    :host {
      display: block;
      padding: 10px 8px;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PickerEmpty {
  readonly query = input.required<string>();
  protected readonly params = computed(() => ({ query: this.query() }));
}
