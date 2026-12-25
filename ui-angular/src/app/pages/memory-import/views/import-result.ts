import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { MigrationsMemoryApplyResult } from "@openclaw/gateway-protocol";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { artifactLabel, detailString, memoryText } from "../state/memory-items";

/** The files that help to repair or undo an import. */
const ARTIFACTS = [
  { label: "memoryImport.recoveryFile", key: "recoveryPath" },
  { label: "memoryImport.recoveryJournal", key: "recoveryRecordPath" },
  { label: "memoryImport.itemBackup", key: "backupPath" },
] as const;

/** What an import did, and where its backups and unfinished files are. */
@Component({
  selector: "app-memory-import-result",
  imports: [InlineAlert, TranslatePipe],
  template: `
    <app-inline-alert
      class="memory-import__result"
      [class.memory-import__result--incomplete]="incomplete()"
      [tone]="incomplete() ? 'danger' : 'success'"
      [heading]="
        (incomplete() ? 'memoryImport.importIncomplete' : 'memoryImport.importComplete') | t
      "
    >
      <p>{{ summary() }}</p>
      @if (result().reportDir; as path) {
        <p class="memory-import__result-path">
          {{ "memoryImport.reportSaved" | t }}: <code [title]="path">{{ path }}</code>
        </p>
      }
      @if (details().length > 0) {
        <ul class="memory-import__result-issues">
          @for (item of details(); track item.id) {
            <li>
              <strong>{{ item.name }}</strong>
              <span>{{ item.message }}</span>
              @if (item.artifacts.length > 0) {
                <dl>
                  @for (artifact of item.artifacts; track artifact.label) {
                    <div class="memory-import__result-artifact">
                      <dt>{{ artifact.label | t }}</dt>
                      <dd>
                        <code [title]="artifact.path">{{ artifact.path }}</code>
                      </dd>
                    </div>
                  }
                </dl>
              }
            </li>
          }
        </ul>
      }
    </app-inline-alert>
  `,
  styles: `
    :host {
      display: block;
      padding: var(--space-3);
    }

    p,
    ul,
    dl,
    dd {
      margin: 0;
      padding: 0;
    }

    ul {
      display: grid;
      gap: var(--space-2);
      margin-block-start: var(--space-2);
      list-style: none;
    }

    li {
      display: grid;
      gap: 2px;
      min-width: 0;
    }

    strong {
      font-weight: 600;
    }

    code {
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);
      overflow-wrap: anywhere;
    }

    dl {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 2px var(--space-2);

      > div {
        display: grid;
        grid-column: 1 / -1;
        grid-template-columns: subgrid;
        align-items: baseline;
      }
    }

    @media (max-width: 640px) {
      dl > div {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportResult {
  readonly result = input.required<MigrationsMemoryApplyResult>();

  protected readonly incomplete = computed(() => {
    const { errors, conflicts } = this.result().summary;
    return errors > 0 || conflicts > 0;
  });
  protected readonly summary = computed(() => {
    const { migrated, errors, conflicts } = this.result().summary;
    return this.incomplete()
      ? memoryText("importedWithIssues", { migrated, errors, conflicts })
      : memoryText("importedCount", { count: migrated });
  });
  /** A file that was copied is only named when its recovery record is still there. */
  protected readonly details = computed(() =>
    this.result()
      .items.filter(
        (item) =>
          item.status === "error" ||
          item.status === "conflict" ||
          detailString(item, "recoveryRecordPath") !== undefined,
      )
      .map((item) => ({
        id: item.id,
        name: artifactLabel(item),
        message: formatUiExternalText(item.reason ?? item.message, item.status),
        artifacts: ARTIFACTS.flatMap(({ label, key }) => {
          const path = detailString(item, key);
          return path ? [{ label, path }] : [];
        }),
      })),
  );
}
