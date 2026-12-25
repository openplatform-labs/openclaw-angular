import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import type { SessionUsageCreator } from "@openclaw-src/shared/usage-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SessionOwnerChip } from "../../../shared/identity/session-owner-chip";
import type { UsageMetric } from "./daily-chart.model";

export type CreatorRow = {
  readonly key: string;
  readonly actor: SessionUsageCreator["actor"];
  readonly label: string;
  /** Of the total, as a CSS width. */
  readonly share: string;
  readonly tokens: string;
  readonly cost: string;
  readonly sessionCount: number;
  readonly selected: boolean;
};

/** One part of the list in UsageCreators. */
@Component({
  selector: "app-usage-creator-table",
  imports: [SessionOwnerChip, TranslatePipe],
  template: `
    <table class="usage-creators-table">
      <thead>
        <tr>
          <th scope="col">{{ "usage.creators.identity" | t }}</th>
          <th scope="col">{{ "usage.metrics.tokens" | t }}</th>
          <th scope="col">{{ "usage.metrics.cost" | t }}</th>
          <th scope="col">{{ "usage.overview.sessions" | t }}</th>
        </tr>
      </thead>
      <tbody>
        @for (row of rows(); track row.key) {
          <tr
            [class.selected]="row.selected"
            [class.usage-creator-row--unrecorded]="!row.actor"
            [attr.title]="row.actor ? null : ('usage.creators.unattributedHint' | t)"
          >
            <th scope="row">
              <button
                type="button"
                class="usage-creator-select"
                [attr.aria-pressed]="row.selected"
                (click)="creatorSelect.emit(row.key)"
              >
                <span class="usage-creator-name">
                  @if (row.actor?.id) {
                    <span aria-hidden="true">
                      <openclaw-session-owner-chip [owner]="row.actor" size="row" />
                    </span>
                  }
                  <span class="usage-creator-label">{{ row.label }}</span>
                </span>
                <span class="usage-creator-track" aria-hidden="true">
                  <span [style.width]="row.share"></span>
                </span>
              </button>
            </th>
            <td [class.usage-creator-primary]="metric() === 'tokens'">{{ row.tokens }}</td>
            <td [class.usage-creator-primary]="metric() === 'cost'">{{ row.cost }}</td>
            <td>{{ row.sessionCount }}</td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styleUrl: "./creator-table.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreatorTable {
  readonly rows = input.required<readonly CreatorRow[]>();
  readonly metric = input.required<UsageMetric>();
  readonly creatorSelect = output<string>();
}
