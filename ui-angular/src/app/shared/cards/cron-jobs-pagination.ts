import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { CdsButton } from "../carbon/elements/button";

registerEnglishCatalog(registerCronEnglish);

/** Below a list of automations: how many of them are shown, and the button for more. */
@Component({
  selector: "app-cron-jobs-pagination",
  imports: [CdsButton, TranslatePipe],
  template: `
    <span class="count">{{ "cron.list.shownOf" | t: counts() }}</span>
    @if (hasMore()) {
      <cds-button
        kind="tertiary"
        size="sm"
        [disabled]="loading() || loadingMore()"
        (click)="request()"
      >
        <span class="labels">
          <span [class.off]="loadingMore()">{{ "cron.list.loadMore" | t }}</span>
          <span [class.off]="!loadingMore()">{{ "cron.list.loading" | t }}</span>
        </span>
      </cds-button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      justify-content: space-between;
      padding: var(--space-2) var(--space-4);
      border-top: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
      font-size: var(--control-ui-text-sm);
    }

    .count {
      min-width: 0;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    /* Both labels take their place, so the button keeps its width. */
    .labels {
      display: grid;

      > * {
        grid-area: 1 / 1;
      }
    }

    .off {
      visibility: hidden;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronJobsPagination {
  readonly shown = input.required<number>();
  readonly total = input.required<number>();
  readonly hasMore = input.required({ transform: flag });
  /** The list itself is loading. */
  readonly loading = input(false, { transform: flag });
  readonly loadingMore = input(false, { transform: flag });
  readonly loadMore = output();

  protected readonly counts = computed(() => ({
    shown: String(this.shown()),
    total: String(Math.max(this.total(), this.shown())),
  }));

  protected request(): void {
    if (!this.loading() && !this.loadingMore()) {
      this.loadMore.emit();
    }
  }
}
