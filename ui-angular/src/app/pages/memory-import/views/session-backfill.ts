import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { MemoryImportStore } from "../state/memory-import.store";
import { BackfillResults } from "./backfill-results";
import { ImportConfirmation } from "./import-confirmation";

/** Copies excerpts of past sessions into the memory of the agent, and takes them back. */
@Component({
  selector: "app-memory-session-backfill",
  imports: [
    BackfillResults,
    Button,
    ImportConfirmation,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    TranslatePipe,
  ],
  template: `
    <app-settings-section
      [heading]="'memoryImport.backfill.title' | t"
      [description]="'memoryImport.backfill.subtitle' | t"
    >
      @if (store.backfillAvailable()) {
        <app-settings-row
          stacked="narrow"
          [label]="'memoryImport.backfill.dateRange' | t"
          [description]="'memoryImport.backfill.dateRangeHint' | t"
        >
          <div class="memory-import__backfill-dates">
            @for (end of ends; track end) {
              <label>
                <span>{{ "memoryImport.backfill." + end | t }}</span>
                <input
                  #date
                  type="date"
                  [value]="store.dates()[end]"
                  [disabled]="store.busy()"
                  (input)="store.setDate(end, date.value)"
                />
              </label>
            }
          </div>
        </app-settings-row>
        <app-settings-row stacked="narrow" [label]="'memoryImport.backfill.actions' | t">
          <div class="memory-import__backfill-actions">
            <button
              appButton
              type="button"
              kind="tertiary"
              data-test-id="memory-backfill-preview"
              [attr.aria-label]="
                store.previewing() ? ('memoryImport.backfill.previewing' | t) : null
              "
              [busy]="store.previewing()"
              [disabled]="!store.connected() || (store.busy() && !store.previewing())"
              (click)="store.backfill('preview')"
            >
              {{ "memoryImport.backfill.preview" | t }}
            </button>
            <button
              appButton
              type="button"
              data-test-id="memory-backfill-apply"
              [attr.aria-label]="applying() ? ('memoryImport.backfill.applying' | t) : null"
              [busy]="applying()"
              [disabled]="!store.connected() || (store.busy() && !applying())"
              (click)="store.backfill('apply')"
            >
              {{ "memoryImport.backfill.apply" | t }}
            </button>
            <button
              appButton
              type="button"
              kind="danger"
              data-test-id="memory-backfill-rollback"
              [disabled]="!store.connected() || store.busy()"
              (click)="store.requestRollback()"
            >
              {{ "memoryImport.backfill.rollback" | t }}
            </button>
          </div>
        </app-settings-row>
        <app-memory-backfill-results />
      } @else {
        <app-settings-empty [message]="'memoryImport.backfill.unavailable' | t" />
      }
    </app-settings-section>
    @if (store.rollbackPending()) {
      <app-memory-import-confirmation
        danger
        testId="memory-backfill-rollback-confirm"
        [heading]="'memoryImport.backfill.rollbackConfirmTitle' | t"
        [description]="'memoryImport.backfill.rollbackConfirmDescription' | t"
        [note]="'memoryImport.backfill.rollbackWarning' | t"
        [confirmLabel]="'memoryImport.backfill.rollback' | t"
        [connected]="store.connected()"
        [busy]="store.busy()"
        (confirmed)="store.backfill('rollback')"
        (dismissed)="store.cancelRollback()"
      />
    }
  `,
  // The field tokens of Carbon on the browser's own date field, which opens the calendar of a phone.
  styles: `
    :host {
      display: block;
    }

    .memory-import__backfill-dates,
    .memory-import__backfill-actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      justify-content: flex-end;
    }

    label {
      display: grid;
      gap: 4px;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }

    input {
      box-sizing: border-box;
      min-width: 150px;
      height: var(--settings-control-height);
      padding: 0 var(--space-3);
      border: 1px solid var(--field-border);
      border-radius: var(--field-radius);
      background-color: var(--field-bg);
      color: var(--text);
      font-family: inherit;
      font-size: var(--field-font-size);

      &:disabled {
        color: var(--cds-text-disabled);
        cursor: not-allowed;
      }
    }

    @media (max-width: 640px) {
      .memory-import__backfill-dates,
      .memory-import__backfill-actions {
        justify-content: flex-start;
      }

      .memory-import__backfill-dates {
        width: 100%;
      }

      label {
        flex: 1 1 130px;
      }

      input {
        width: 100%;
        min-width: 0;
      }
    }
  `,
  host: { "data-test-id": "memory-session-backfill" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionBackfill {
  protected readonly store = inject(MemoryImportStore);
  protected readonly ends = ["from", "to"] as const;
  protected readonly applying = () => this.store.backfillBusy() === "apply";
}
