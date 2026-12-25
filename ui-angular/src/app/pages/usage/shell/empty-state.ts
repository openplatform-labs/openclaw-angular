import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { Button } from "../../../shared/ui/button";
import { UsagePageStore } from "../state/usage-page.store";

/** A complete report without any usage. */
@Component({
  selector: "app-usage-empty-state",
  imports: [Button, SettingsGroup, TranslatePipe],
  template: `
    <app-settings-group>
      <div class="usage-empty-state">
        <h2 class="usage-empty-state__title">{{ "usage.empty.title" | t }}</h2>
        <p class="usage-empty-state__subtitle">{{ "usage.empty.subtitle" | t }}</p>
        <button
          appButton
          type="button"
          [busy]="store.manualRefreshPending()"
          [attr.aria-disabled]="waiting() ? 'true' : null"
          (click)="refresh()"
        >
          {{ "common.refresh" | t }}
        </button>
      </div>
    </app-settings-group>
  `,
  styles: `
    /* From ui/src/styles/usage.css. */
    .usage-empty-state {
      display: grid;
      gap: 8px;
      justify-items: start;
      padding: var(--space-4);
    }

    .usage-empty-state__title,
    .usage-empty-state__subtitle {
      margin: 0;
    }

    .usage-empty-state__title {
      color: var(--text-strong);
      font-size: 20px;
      font-weight: 700;
    }

    .usage-empty-state__subtitle {
      max-width: 640px;
      margin-block-end: 4px;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageEmptyState {
  protected readonly store = inject(UsagePageStore);
  /** The button keeps the focus while it waits, so it is not really disabled. */
  protected readonly waiting = computed(
    () => this.store.loading() || this.store.manualRefreshPending(),
  );

  protected refresh(): void {
    if (!this.waiting()) {
      void this.store.refresh();
    }
  }
}
