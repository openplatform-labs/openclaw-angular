import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import chevron from "@carbon/icons/es/chevron--right/16.js";
import documentIcon from "@carbon/icons/es/document/16.js";
import type { MemoryMigrationItem, MemoryMigrationProviderPlan } from "@openclaw/gateway-protocol";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Checkbox } from "../../../shared/ui/checkbox";
import { CollectionReaders } from "../state/collection-readers";
import { MemoryImportStore } from "../state/memory-import.store";
import {
  artifactLabel,
  conflictReason,
  type MemoryCollection,
  memoryCount,
  memoryText,
} from "../state/memory-items";
import { ImportFileLabel } from "./import-file-label";

/** Longer lists are closed at first. */
const OPEN_FILES = 4;

/** Files that are chosen together, for example those of one project, and the list of them. */
@Component({
  selector: "app-memory-import-collection",
  imports: [Checkbox, IconDirective, ImportFileLabel, SettingsStatus, TranslatePipe],
  template: `
    <div class="memory-import__collection-header">
      <app-checkbox
        class="memory-import__collection-choice"
        [checked]="checked()"
        [disabled]="selectable().length === 0 || store.selectionLocked()"
        (checkedChange)="store.toggleCollection(provider().providerId, selectable(), $event)"
      >
        <strong>{{ collection().label }}</strong>
        <small>{{ size() }}</small>
      </app-checkbox>
      @if (conflicts() > 0) {
        <app-settings-status
          kind="warn"
          [label]="text('alreadyImported', { count: conflicts() })"
        />
      }
    </div>
    <details #details [open]="startsOpen()">
      <summary><svg [appIcon]="chevron"></svg>{{ "memoryImport.reviewFiles" | t }}</summary>
      <ul #list class="memory-import__files" [attr.tabindex]="startsOpen() ? null : 0">
        @for (file of files(); track file.item.id) {
          <li>
            <svg [appIcon]="documentIcon"></svg>
            <app-memory-import-file-label [path]="file.path" [source]="file.item.source" />
            <span class="memory-import__file-status" [attr.data-status]="file.item.status">{{
              file.status
            }}</span>
            @if (file.reason) {
              <small>{{ file.reason }}</small>
            }
          </li>
        }
      </ul>
    </details>
  `,
  styleUrl: "./import-collection.css",
  host: { class: "memory-import__collection" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportCollection {
  readonly provider = input.required<MemoryMigrationProviderPlan>();
  readonly collection = input.required<MemoryCollection>();

  protected readonly store = inject(MemoryImportStore);
  protected readonly chevron = chevron;
  protected readonly documentIcon = documentIcon;
  protected readonly text = memoryText;
  protected readonly selectable = computed(() =>
    this.collection()
      .items.filter(({ status }) => status === "planned")
      .map(({ id }) => id),
  );
  protected readonly checked = computed(() => {
    const ids = this.selectable();
    const selected = this.store.selected()[this.provider().providerId] ?? [];
    return ids.length > 0 && ids.every((id) => selected.includes(id));
  });
  protected readonly size = computed(() =>
    memoryCount("fileCount", this.collection().items.length),
  );
  protected readonly conflicts = computed(
    () => this.collection().items.filter(({ status }) => status === "conflict").length,
  );
  protected readonly startsOpen = computed(() => this.collection().items.length <= OPEN_FILES);
  protected readonly files = computed(() =>
    this.collection().items.map((item) => ({
      item,
      path: artifactLabel(item),
      status: fileStatus(item),
      reason: conflictReason(item),
    })),
  );

  private readonly details = viewChild.required<ElementRef<HTMLDetailsElement>>("details");
  private readonly list = viewChild.required<ElementRef<HTMLElement>>("list");

  constructor() {
    const readers = inject(CollectionReaders);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const { providerId, planFingerprint } = this.provider();
      if (planFingerprint) {
        const stop = readers.present({
          providerId,
          collectionId: this.collection().id,
          fingerprint: planFingerprint,
          defaultOpen: this.startsOpen(),
          details: this.details().nativeElement,
          list: this.list().nativeElement,
        });
        destroyRef.onDestroy(stop);
      }
    });
  }
}

function fileStatus({ status }: MemoryMigrationItem): string {
  switch (status) {
    case "planned":
      return t("memoryImport.ready");
    case "conflict":
      return t("memoryImport.existing");
    default:
      return status;
  }
}
