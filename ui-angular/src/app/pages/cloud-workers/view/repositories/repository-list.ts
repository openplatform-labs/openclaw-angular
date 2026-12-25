import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { formatRelativeTimestamp } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../../../core/adapters/visible-clock";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";

/** The repositories that ran in the cloud. A press shows one beside the list. */
@Component({
  selector: "app-cloud-repository-list",
  template: `
    @for (entry of entries(); track entry.key) {
      <button
        type="button"
        class="cloud-environments__row"
        [class.cloud-environments__row--selected]="entry.key === current()"
        [attr.aria-pressed]="entry.key === current()"
        (click)="state.select(entry.key)"
      >
        <span>{{ entry.label }}</span>
        <span class="cloud-environments__status">{{ entry.status }}</span>
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 4px;
      min-width: 0;
    }

    button {
      display: grid;
      gap: 6px;
      width: 100%;
      padding: 14px 16px;
      border: 1px solid transparent;
      border-radius: var(--radius-md);
      background: transparent;
      color: var(--text);
      font: inherit;
      text-align: start;
      overflow-wrap: anywhere;

      &:hover {
        background: var(--bg-hover);
      }
    }

    .cloud-environments__row--selected {
      border-color: var(--border);
      background: var(--card);
    }

    .cloud-environments__status {
      color: var(--muted);
      font-size: 13px;

      /* Keeps the height of a row whose state is not known yet. */
      &::before {
        content: "\\200b";
      }
    }

    @media (max-width: 900px) and (min-width: 561px) {
      button {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
      }
    }

    @media (forced-colors: active) {
      button:not(.cloud-environments__row--selected) {
        border-color: Canvas;
      }

      .cloud-environments__row--selected {
        border-color: Highlight;
      }
    }
  `,
  host: {
    class: "cloud-environments__list",
    role: "group",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepositoryList {
  protected readonly state = inject(CloudEnvironmentsState);
  private readonly minute = createVisibleTime(60_000);

  protected readonly label = computed(() => t("cloudWorkersPage.environments.repositories"));
  protected readonly current = computed(() => this.state.current()?.key);
  protected readonly entries = computed(() => {
    this.minute();
    return this.state.repositories().map(({ key, label, stateLabel, readyAt }) => ({
      key,
      label,
      status: [stateLabel, readyAt !== undefined && formatRelativeTimestamp(readyAt)]
        .filter(Boolean)
        .join(" · "),
    }));
  });
}
