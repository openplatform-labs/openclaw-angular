import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import { formatNumber, formatResourceBytes } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SearchField } from "../../../shared/ui/search-field";
import type { ModelPull } from "../state/model-pull";
import { fitTier, type ModelSearchRow } from "../state/model-search";

/** Finds a model to download. Choosing one only fills in its name. */
@Component({
  selector: "app-model-search-list",
  imports: [RetryAction, SearchField, TranslatePipe],
  template: `
    <app-search-field
      size="sm"
      [label]="'modelProviders.pull.search' | t"
      [placeholder]="'modelProviders.pull.searchPlaceholder' | t"
      [disabled]="disabled()"
      [(query)]="query"
      (queryChange)="search().setQuery($event)"
    />
    @if (listed() || state().phase !== "idle") {
      <div [class.model-pull-search__results]="listed()">
        @switch (state().phase) {
          @case ("loading") {
            <div class="note" role="status">{{ "modelProviders.pull.searching" | t }}</div>
          }
          @case ("ready") {
            @if (state().rows.length === 0) {
              <div class="note" role="status">{{ "modelProviders.pull.searchEmpty" | t }}</div>
            }
          }
          @case ("error") {
            <div class="note" role="alert">
              <span>{{ state().message }}</span>
              <app-retry-action
                [label]="'modelProviders.pull.searchRetry' | t"
                [disabled]="disabled()"
                (retry)="search().retry()"
              />
            </div>
          }
        }
        @for (row of state().rows; track $index) {
          <button
            type="button"
            class="model-pull-search__row"
            [disabled]="disabled()"
            (click)="chosen.emit(row.name)"
          >
            <span>{{ row.name }}</span>
            <span class="meta">
              <span>{{ popularity(row) }}</span>
              <span [attr.data-fit]="tier(row)">{{ memory(row) }}</span>
            </span>
          </button>
        }
      </div>
    }
  `,
  host: { class: "model-pull-search" },
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      width: 100%;
      min-width: 0;
    }

    /* A fixed height, so the page keeps its place while the results change. */
    .model-pull-search__results {
      display: grid;
      align-content: start;
      gap: var(--space-1);
      block-size: 10rem;
      overflow-y: auto;
    }

    .note {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      min-block-size: 2.25rem;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      overflow-wrap: anywhere;
    }

    .model-pull-search__row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1) var(--space-3);
      justify-content: space-between;
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: transparent;
      color: var(--text);
      font-size: var(--control-ui-text-md);
      text-align: start;
      overflow-wrap: anywhere;

      &:hover:not(:disabled) {
        background: var(--bg-hover);
      }

      &:focus-visible {
        outline: 2px solid var(--ring);
        outline-offset: -2px;
      }

      &:disabled {
        color: var(--cds-text-disabled);
      }
    }

    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-2);
      color: var(--muted);
      font-size: var(--control-ui-text-xs);

      > :empty {
        display: none;
      }

      [data-fit="ok"] {
        color: var(--ok);
      }

      [data-fit="tight"] {
        color: var(--warn);
      }

      [data-fit="high"] {
        color: var(--danger);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelSearchList {
  readonly search = input.required<ModelPull["search"]>();
  readonly disabled = input.required<boolean>();
  readonly chosen = output<string>();

  protected query = "";
  protected readonly state = () => this.search().state();
  /** Stays until the search is cleared, also while the next one runs. */
  protected readonly listed = linkedSignal<ReturnType<ModelPull["search"]["state"]>, boolean>({
    source: () => this.search().state(),
    computation: ({ phase, rows }, previous) =>
      phase !== "idle" && (rows.length > 0 || previous?.value === true),
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.search().setQuery(""));
  }

  protected tier(row: ModelSearchRow) {
    return fitTier(row.fit);
  }

  protected popularity({ name, pulls }: ModelSearchRow): string {
    const source = name.startsWith("docker.io/")
      ? t("modelProviders.pull.searchDockerHub")
      : name.startsWith("hf.co/")
        ? t("modelProviders.pull.searchHuggingFace")
        : "";
    const count =
      pulls === undefined
        ? ""
        : t("modelProviders.pull.searchPulls", {
            count: formatNumber(pulls, { notation: "compact" }),
          });
    return [source, count].filter(Boolean).join(" · ");
  }

  protected memory({ size, fit }: ModelSearchRow): string {
    return [
      size === undefined ? "" : formatResourceBytes(size),
      fit === undefined ? "" : t("modelProviders.pull.searchFit", { percent: String(fit) }),
    ]
      .filter(Boolean)
      .join(", ");
  }
}
