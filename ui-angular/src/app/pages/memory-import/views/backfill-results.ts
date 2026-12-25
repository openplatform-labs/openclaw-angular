import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { MemoryImportStore } from "../state/memory-import.store";
import { memoryCount, memoryText } from "../state/memory-items";

/** What the import from past sessions found, how far it is, and what was taken back. */
@Component({
  selector: "app-memory-backfill-results",
  imports: [InlineAlert, TranslatePipe],
  template: `
    @if (store.previewError(); as error) {
      <app-inline-alert tone="danger" [heading]="'memoryImport.loadFailed' | t">{{
        error
      }}</app-inline-alert>
    }
    @if (store.preview(); as preview) {
      <div
        class="memory-import__backfill-preview"
        [attr.aria-busy]="store.previewing() ? 'true' : null"
      >
        <strong role="status">{{ previewSummary() }}</strong>
        <ul>
          @for (day of preview.perDay; track day.day) {
            <li>
              <div>
                <strong>{{ day.day }}</strong>
                <span>{{ text("backfill.candidateCount", { count: day.candidateCount }) }}</span>
              </div>
              @if (day.sample.length > 0) {
                <ul>
                  @for (sample of day.sample; track $index) {
                    <li>{{ sample }}</li>
                  }
                </ul>
              }
            </li>
          } @empty {
            <li>{{ "memoryImport.backfill.noCandidates" | t }}</li>
          }
        </ul>
        @if (preview.legacyProgress?.length) {
          <app-inline-alert tone="warning">{{
            "memoryImport.backfill.legacyMatches" | t
          }}</app-inline-alert>
        }
        @if (preview.truncated) {
          <app-inline-alert tone="warning">{{
            "memoryImport.backfill.previewTruncated" | t
          }}</app-inline-alert>
        }
      </div>
    }
    @if (progress(); as progress) {
      <div class="memory-import__backfill-progress">
        <div role="status">
          <strong>{{ progress.summary }}</strong>
          <span>{{ progress.processed }}</span>
        </div>
        @if (progress.hasLegacyMatches) {
          <app-inline-alert tone="warning">{{
            "memoryImport.backfill.legacyMatches" | t
          }}</app-inline-alert>
        }
      </div>
    }
    @if (store.rollbackResult(); as rollback) {
      <div role="status">
        <strong>{{ "memoryImport.backfill.rollbackComplete" | t }}</strong>
        <span>{{
          text("backfill.rollbackCounts", { staged: rollback.removedStagedEntries })
        }}</span>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      color: var(--text);
      font-size: var(--control-ui-text-sm);

      > div {
        display: grid;
        gap: var(--space-2);
        padding: var(--list-row-padding);
        overflow-wrap: anywhere;
      }

      > app-inline-alert {
        margin: var(--space-3) var(--space-4);
      }
    }

    [aria-busy="true"] {
      opacity: 0.6;
    }

    ul {
      display: grid;
      gap: 6px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .memory-import__backfill-preview > ul > li {
      display: grid;
      gap: 4px;
      padding-block-start: 6px;
      border-block-start: 1px solid var(--cds-border-subtle);

      > div {
        display: flex;
        gap: var(--space-2);
        justify-content: space-between;
      }

      > ul {
        color: var(--muted);
        font-size: var(--control-ui-text-xs);
      }
    }

    .memory-import__backfill-progress > [role="status"] {
      display: grid;
      gap: 6px;
    }

    span {
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackfillResults {
  protected readonly store = inject(MemoryImportStore);
  protected readonly text = memoryText;
  protected readonly previewSummary = computed(() => {
    const preview = this.store.preview();
    return (
      preview &&
      memoryText("backfill.previewSummary", { candidates: preview.candidates, days: preview.days })
    );
  });
  protected readonly progress = computed(() => {
    const progress = this.store.progress();
    if (!progress) {
      return null;
    }
    const { complete, staged, days, candidates, hasLegacyMatches } = progress;
    const processed = memoryText("backfill.processedCandidates", { count: candidates });
    return {
      summary: complete
        ? memoryText("backfill.complete", { count: staged })
        : memoryText("backfill.progress", { days, staged }),
      processed: `${processed} · ${memoryCount("backfill.processedDayCount", days)}`,
      hasLegacyMatches,
    };
  });
}
