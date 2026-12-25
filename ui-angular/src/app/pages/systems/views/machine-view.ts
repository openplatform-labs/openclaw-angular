import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { readSystemsChart } from "../state/systems-machine-model";
import { SystemsStore } from "../state/systems.store";
import { SystemsDesktopArea } from "./desktop-area";
import { SystemsHistoryError } from "./history-error";
import { SystemsMachineFacts, SystemsScreenCard } from "./machine-rail";
import { SystemsSeriesChart } from "./series-chart";

/** The selected machine: its screen, its readings over time, and what is known about it. */
@Component({
  selector: "app-systems-machine-view",
  imports: [
    SystemsDesktopArea,
    SystemsHistoryError,
    SystemsMachineFacts,
    SystemsScreenCard,
    SystemsSeriesChart,
    TranslatePipe,
  ],
  template: `
    @if (store.machine(); as machine) {
      @if (machine.chips.length) {
        <ul class="systems-chips" [attr.aria-label]="'systems.specs' | t">
          @for (chip of machine.chips; track $index) {
            <li class="systems-num">{{ chip }}</li>
          }
        </ul>
      }
      @if (store.screenVisible()) {
        <app-systems-desktop-area />
      }
      <section class="systems-charts" [attr.aria-label]="'systems.telemetry' | t">
        <app-systems-history-error />
        @if (machine.reporting) {
          @if (machine.stale) {
            <p class="systems-charts__stale" role="status">{{ "systems.staleReadings" | t }}</p>
          }
          @for (row of charts(); track row.chart.id) {
            <div class="systems-chart-row" [attr.data-metric]="row.chart.id">
              <div class="systems-chart-row__label">
                <strong>{{ row.chart.label }}</strong>
                <span>{{ row.chart.hint }}</span>
              </div>
              <app-systems-chart
                grid
                [label]="row.chart.label"
                [lines]="row.chart.lines"
                [from]="machine.from"
                [to]="machine.to"
                [height]="96"
                [limit]="row.chart.limit"
                [floorMax]="row.chart.floorMax"
                [cursorAt]="cursor()"
                (cursorMove)="cursor.set($event)"
              />
              <div class="systems-chart-row__value">
                <strong class="systems-num">{{ row.reading.value }}</strong>
                <span class="systems-num">{{ row.reading.note }}</span>
              </div>
            </div>
          }
          <div class="systems-chart-axis systems-num" aria-hidden="true">
            @for (tick of machine.ticks; track $index) {
              <span>{{ tick }}</span>
            }
            <span>{{ "systems.now" | t }}</span>
          </div>
          @if (machine.collecting) {
            <p class="systems-charts__note">{{ "systems.collectingHistory" | t }}</p>
          }
        } @else {
          <p class="systems-panel__empty" role="status">
            {{
              (store.telemetryLoading() ? "systems.telemetryLoading" : "systems.noTelemetry") | t
            }}
          </p>
        }
      </section>
      <aside class="systems-rail">
        <app-systems-screen-card />
        <app-systems-machine-facts [machine]="machine" />
      </aside>
    }
  `,
  styleUrls: ["./styles/shared.css", "./styles/panel.css", "./styles/machine-view.css"],
  host: { class: "systems-machine-page" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsMachineView {
  protected readonly store = inject(SystemsStore);
  /** The time under the pointer, marked in every chart. */
  protected readonly cursor = signal<number | null>(null);
  protected readonly charts = computed(() =>
    (this.store.machine()?.charts ?? []).map((chart) => ({
      chart,
      reading: readSystemsChart(chart, this.cursor()),
    })),
  );
}
