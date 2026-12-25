import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { MemoryMigrationProviderPlan } from "@openclaw/gateway-protocol";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsEmpty,
  SettingsStatus,
  SettingsValue,
} from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { MemoryImportStore } from "../state/memory-import.store";
import {
  groupMemoryItems,
  memoryCount,
  memoryProviderLabel,
  memoryText,
} from "../state/memory-items";
import { ImportCollection } from "./import-collection";
import { ImportResult } from "./import-result";

/** The memory that another assistant left on the computer of the gateway. */
@Component({
  selector: "app-memory-import-provider",
  imports: [
    Button,
    ImportCollection,
    ImportResult,
    InlineAlert,
    ProviderIcon,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    SettingsValue,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [description]="description() | t">
      <span data-section-heading class="memory-import__provider-title">
        <app-provider-icon [provider]="provider().providerId" />{{ label() }}
      </span>
      @if (!provider().error) {
        <app-settings-status
          data-section-action
          [kind]="provider().found ? 'ok' : 'muted'"
          [label]="status()"
        />
      }
      @if (error(); as error) {
        <app-inline-alert data-section-notice tone="danger">{{ error }}</app-inline-alert>
      } @else if (provider().found) {
        @if (provider().source; as source) {
          <app-settings-row class="memory-import__row" [label]="'memoryImport.source' | t">
            <app-settings-value mono [value]="source" />
          </app-settings-row>
        }
        @if (provider().target; as target) {
          <app-settings-row class="memory-import__row" [label]="'memoryImport.destination' | t">
            <app-settings-value mono [value]="target + '/memory/imports/'" />
          </app-settings-row>
        }
        @for (collection of collections(); track key(collection.id)) {
          <app-memory-import-collection [provider]="provider()" [collection]="collection" />
        }
        <app-settings-row
          class="memory-import__row memory-import__row--divided"
          [label]="selection()"
        >
          <button
            appButton
            type="button"
            data-test-id="memory-import-provider-button"
            [attr.aria-label]="importing() ? ('common.importing' | t) : null"
            [busy]="importing()"
            [disabled]="
              !store.connected() ||
              (!importing() && (selected().length === 0 || store.selectionLocked()))
            "
            (click)="store.requestImport(provider().providerId)"
          >
            {{ "memoryImport.importSelected" | t }}
          </button>
        </app-settings-row>
      } @else {
        <app-settings-empty [message]="provider().message ?? ('memoryImport.noMemoryFound' | t)" />
      }
      @if (store.results()[provider().providerId]; as result) {
        <app-memory-import-result [result]="result" />
      }
    </app-settings-section>
  `,
  styles: `
    :host {
      display: block;
    }

    .memory-import__provider-title {
      display: inline-flex;
      gap: var(--space-2);
      align-items: center;
    }

    .memory-import__row--divided {
      border-block-start: 1px solid var(--cds-border-subtle);
    }

    @media (max-width: 640px) {
      app-settings-value {
        text-align: start;
      }
    }
  `,
  host: { "[attr.data-provider-id]": "provider().providerId" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportProvider {
  readonly provider = input.required<MemoryMigrationProviderPlan>();

  protected readonly store = inject(MemoryImportStore);
  protected readonly label = computed(() => memoryProviderLabel(this.provider()));
  protected readonly description = computed(() => {
    switch (this.provider().providerId) {
      case "codex":
        return "memoryImport.codexDescription";
      case "claude":
        return "memoryImport.claudeDescription";
      default:
        return "memoryImport.providerFallback";
    }
  });
  protected readonly status = computed(() => {
    const { found, items } = this.provider();
    return found ? memoryCount("fileCount", items.length) : t("memoryImport.notFound");
  });
  protected readonly error = computed(() => formatUiExternalText(this.provider().error));
  protected readonly collections = computed(() => groupMemoryItems(this.provider().items));
  protected readonly selected = computed(
    () => this.store.selected()[this.provider().providerId] ?? [],
  );
  protected readonly selection = computed(() => {
    const { length } = this.selected();
    return length > 0
      ? memoryText("selectedCount", { count: length })
      : t("memoryImport.selectAtLeastOne");
  });
  protected readonly importing = computed(
    () => this.store.importing() === this.provider().providerId,
  );

  /** Another plan starts with its own lists open or closed. */
  protected key(collectionId: string): string {
    return JSON.stringify([this.provider().planFingerprint, collectionId]);
  }
}
