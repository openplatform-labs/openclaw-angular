import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { MemoryImportStore } from "../state/memory-import.store";
import { memoryProviderLabel, memoryText } from "../state/memory-items";
import { ImportConfirmation } from "./import-confirmation";
import { ImportIntro } from "./import-intro";
import { ImportProvider } from "./import-provider";
import { SessionBackfill } from "./session-backfill";

@Component({
  selector: "app-memory-import-view",
  imports: [
    ImportConfirmation,
    ImportIntro,
    ImportProvider,
    InlineAlert,
    SessionBackfill,
    SettingsEmpty,
    SettingsGroup,
    SettingsPage,
    TranslatePipe,
  ],
  template: `
    @if (store.canAdmin()) {
      <div class="memory-import" data-test-id="memory-import-page">
        <app-settings-page>
          <app-memory-import-intro />
          @if (store.agentId()) {
            <app-memory-session-backfill />
          }
          @if (failure(); as failure) {
            <app-inline-alert tone="danger" [heading]="'memoryImport.loadFailed' | t">{{
              failure
            }}</app-inline-alert>
          }
          @if (store.planView().kind === "pending") {
            <app-settings-group class="memory-import__loading" aria-busy="true">
              <div class="skeleton memory-import__skeleton"></div>
              <div class="skeleton memory-import__skeleton"></div>
            </app-settings-group>
          }
          @for (provider of providers(); track provider.providerId) {
            <app-memory-import-provider [provider]="provider" />
          }
        </app-settings-page>
      </div>
      @if (confirmation(); as confirmation) {
        <app-memory-import-confirmation
          testId="memory-import-confirm"
          [danger]="confirmation.overwrite"
          [heading]="confirmation.heading"
          [description]="confirmation.description"
          [note]="
            (confirmation.overwrite ? 'memoryImport.confirmReplace' : 'memoryImport.confirmBackup')
              | t
          "
          [confirmLabel]="'memoryImport.confirmImport' | t"
          [connected]="store.connected()"
          [busy]="store.importing() !== null"
          (confirmed)="store.confirmImport()"
          (dismissed)="store.cancelImport()"
        />
      }
    } @else {
      <app-settings-page>
        <app-settings-empty live [message]="store.blockedMessage()" />
      </app-settings-page>
    }
  `,
  // The rows are shared components. Their parts can only be reached from outside.
  encapsulation: ViewEncapsulation.None,
  styles: `
    app-memory-import-view {
      display: block;
    }

    @media (max-width: 640px) {
      /* A short value stays beside its name. */
      .memory-import .settings-row.memory-import__row {
        > .settings-row__text {
          flex-basis: auto;
        }

        > .settings-row__control {
          width: auto;
        }
      }
    }

    .memory-import .memory-import__loading {
      display: grid;
      gap: var(--space-3);
      padding: var(--space-3);
    }

    .memory-import__skeleton {
      height: 96px;
      border-radius: var(--radius-md);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemoryImportView {
  protected readonly store = inject(MemoryImportStore);
  protected readonly failure = computed(() => {
    const view = this.store.planView();
    return this.store.error() ?? (view.kind === "failed" ? view.message : null);
  });
  protected readonly providers = computed(() => {
    const view = this.store.planView();
    return view.kind === "ready" ? view.providers : [];
  });
  protected readonly confirmation = computed(() => {
    const confirmation = this.store.confirmation();
    return (
      confirmation && {
        overwrite: confirmation.overwrite,
        heading: t("memoryImport.confirmTitle", {
          provider: memoryProviderLabel(confirmation.provider),
        }),
        description: memoryText("confirmDescription", { count: confirmation.count }),
      }
    );
  });
}
