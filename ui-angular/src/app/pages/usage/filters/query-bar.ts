import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { Button } from "../../../shared/ui/button";
import { UsagePageStore } from "../state/usage-page.store";
import { FilterFields } from "./filter-fields.service";
import { ImeField, isPlainEnter } from "./ime";
import { QueryText } from "./query-text";

/** The text query with its suggestions, for the sheet of a phone. */
@Component({
  selector: "app-usage-query-bar",
  imports: [Button, CdsButton, CdsTextInput, ImeField, QueryText, TranslatePipe],
  template: `
    <div class="usage-query-bar">
      <cds-text-input
        appUsageImeField
        class="usage-query-input"
        size="md"
        hideLabel
        autocomplete="off"
        [label]="'usage.query.placeholder' | t"
        [placeholder]="'usage.query.short' | t"
        [value]="filters.draft()"
        (valueChange)="store.changeQueryDraft($event)"
        (keydown)="keydown($event)"
      />
      <button
        appButton
        type="button"
        kind="tertiary"
        size="md"
        class="usage-query-apply"
        [busy]="store.querySubmitting()"
        [disabled]="!any()"
        (click)="store.applyQuery()"
      >
        {{ "usage.query.apply" | t }}
      </button>
      @if (any()) {
        <cds-button kind="ghost" size="md" (click)="store.clearQuery()">{{
          "usage.filters.clear" | t
        }}</cds-button>
      }
    </div>
    @if (filters.suggestions().length > 0) {
      <div class="usage-query-suggestions">
        @for (suggestion of filters.suggestions(); track suggestion.value) {
          <button
            type="button"
            class="usage-query-suggestion"
            [attr.aria-label]="suggestion.label"
            (click)="filters.applySuggestion(suggestion.value)"
          >
            <app-usage-query-text [text]="suggestion.label" />
          </button>
        }
      </div>
    }
  `,
  host: { class: "usage-query-section" },
  styles: `
    /* From ui/src/styles/usage.css. */
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }

    .usage-query-bar {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
    }

    cds-text-input {
      flex: 1 1 180px;
      min-width: 0;
    }

    .usage-query-suggestions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .usage-query-suggestion {
      display: inline-flex;
      align-items: center;
      min-width: 0;
      min-height: 32px;
      max-width: 100%;
      padding: 5px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-full);
      background: var(--bg-elevated);
      color: var(--text);
      font-size: 12px;
      font-weight: 500;

      &:hover {
        border-color: var(--border-strong);
        background: var(--bg-hover);
        color: var(--text-strong);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueryBar {
  protected readonly store = inject(UsagePageStore);
  protected readonly filters = inject(FilterFields);
  protected readonly any = computed(() => {
    const { query, queryDraft } = this.store.filters();
    return query.trim() !== "" || queryDraft.trim() !== "";
  });

  protected keydown(event: KeyboardEvent): void {
    if (isPlainEnter(event)) {
      event.preventDefault();
      this.store.applyQuery();
    }
  }
}
