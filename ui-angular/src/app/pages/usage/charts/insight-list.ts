import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { AgentRowChip } from "../../../shared/identity/agent-row-chip";

export type InsightItem = {
  readonly label: string;
  readonly value: string;
  readonly sub?: string;
  /** Shows the agent instead of the label. */
  readonly agentId?: string;
  /** The length of the bar, relative to the longest one. */
  readonly weight: number;
};

/** A ranking with bars, for example the models with the highest cost. */
@Component({
  selector: "app-usage-insight-list",
  imports: [AgentRowChip],
  template: `
    <h3 class="usage-insight-title">{{ heading() }}</h3>
    @if (items().length === 0) {
      <div class="usage-insight-empty">{{ emptyText() }}</div>
    } @else {
      <div class="usage-list" [class.usage-list--error]="error()">
        @for (item of items(); track $index) {
          <div class="usage-list-item" [class.usage-list-item--lead]="$first">
            <span class="usage-list-label" [attr.title]="item.agentId ? null : item.label">
              @if (item.agentId) {
                <openclaw-agent-row-chip [agentId]="item.agentId" />
              } @else {
                {{ item.label }}
              }
            </span>
            <span class="usage-list-value">{{ item.value }}</span>
            <span class="usage-list-bar" aria-hidden="true">
              <span [style.width]="widths()[$index]"></span>
            </span>
            @if (item.sub) {
              <span class="usage-list-sub" [attr.title]="item.sub">{{ item.sub }}</span>
            }
          </div>
        }
      </div>
    }
  `,
  styleUrl: "./insight-list.css",
  host: { class: "usage-insight-card" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InsightList {
  readonly heading = input.required<string>();
  readonly items = input.required<readonly InsightItem[]>();
  readonly emptyText = input.required<string>();
  readonly error = input(false);

  protected readonly widths = computed(() => {
    const max = Math.max(0, ...this.items().map((item) => item.weight));
    return this.items().map((item) => `${max > 0 ? (item.weight / max) * 100 : 0}%`);
  });
}
