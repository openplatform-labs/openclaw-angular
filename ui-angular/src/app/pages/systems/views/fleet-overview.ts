import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { formatTimeAgo } from "@ui/lib/format.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { formatBytes } from "../state/systems-labels";
import type { SystemsChartLine } from "../state/systems-machine-model";
import { SystemsStore } from "../state/systems.store";
import { SystemsHistoryError } from "./history-error";
import { SystemsMachineCardView } from "./machine-card";
import { SystemsSeriesChart } from "./series-chart";

/** The place of the overview while the first list of machines is on its way. */
@Component({
  selector: "app-systems-fleet-skeleton",
  template: `
    <div class="systems-fleet" aria-busy="true">
      <div class="systems-band skeleton" aria-hidden="true"></div>
      <div class="systems-cards">
        @for (card of [0, 1, 2, 3]; track card) {
          <div class="systems-card--skeleton skeleton" aria-hidden="true"></div>
        }
      </div>
    </div>
  `,
  styleUrl: "./styles/fleet-overview.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsFleetSkeleton {}

/** Every machine at a glance: totals, their common load, a card for each, and who is offline. */
@Component({
  selector: "app-systems-fleet-overview",
  imports: [
    IconDirective,
    SystemsHistoryError,
    SystemsMachineCardView,
    SystemsSeriesChart,
    TranslatePipe,
  ],
  template: `
    @let totals = fleet().totals;
    @let load = fleet().load;
    <div class="systems-fleet">
      <section class="systems-band" [attr.aria-label]="'systems.fleet' | t">
        <dl class="systems-band__stats">
          <div>
            <dt>{{ "systems.onlineCount" | t }}</dt>
            <dd class="systems-num">
              <span>{{ fleet().onlineCount }}</span>
              <small> {{ "systems.ofTotal" | t: { total: "" + fleet().machineCount } }}</small>
            </dd>
          </div>
          <div>
            <dt>{{ "systems.cores" | t }}</dt>
            <dd class="systems-num">{{ totals.cores ?? "—" }}</dd>
          </div>
          <div>
            <dt>{{ "systems.busy" | t }}</dt>
            <dd class="systems-num">
              <span>{{ totals.busyPercent === undefined ? "—" : totals.busyPercent + "%" }}</span>
              @if (totals.load !== undefined) {
                <small> {{ "systems.coresBusy" | t: { count: totals.load.toFixed(1) } }}</small>
              }
            </dd>
          </div>
          <div>
            <dt>{{ "systems.memory" | t }}</dt>
            <dd class="systems-num">
              <span>{{ formatBytes(totals.memoryUsed) }}</span>
              @if (totals.memoryTotal !== undefined) {
                <small> / {{ formatBytes(totals.memoryTotal) }}</small>
              }
            </dd>
          </div>
          <div>
            <dt>{{ "systems.diskFree" | t }}</dt>
            <dd class="systems-num">
              <span>{{ formatBytes(totals.diskFree) }}</span>
              @if (totals.diskTotal !== undefined) {
                <small> / {{ formatBytes(totals.diskTotal) }}</small>
              }
            </dd>
          </div>
        </dl>
        <div class="systems-band__chart">
          @let caption = "systems.fleetLoadCaption" | t: { range: rangeKey() | t };
          <div class="systems-band__caption">
            <span>{{ caption }}</span>
            @if (load.peak; as peak) {
              <span class="systems-num">{{
                "systems.peak"
                  | t: { value: peak.value.toFixed(1), time: formatTimeAgo(load.to - peak.at) }
              }}</span>
            }
          </div>
          <app-systems-chart
            [label]="caption"
            [lines]="lines()"
            [from]="load.from"
            [to]="load.to"
            [height]="56"
            [floorMax]="load.floorMax"
          />
          <app-systems-history-error />
        </div>
      </section>
      <div class="systems-cards">
        @for (card of fleet().cards; track card.id) {
          <app-systems-machine-card
            [card]="card"
            [from]="load.from"
            [to]="load.to"
            (open)="store.select(card.id)"
          />
        }
        @if (fleet().inviteMachine) {
          <div class="systems-card--add">
            <svg [appIcon]="iconFor('plus')"></svg>
            <strong>{{ "systems.addMachine" | t }}</strong>
            <p>{{ "systems.addMachineHint" | t }}</p>
            <code>openclaw node run --pair …</code>
          </div>
        }
      </div>
      @if (fleet().offline; as offline) {
        @if (offline.length) {
          <section class="systems-panel" [attr.aria-label]="'systems.offline' | t">
            <header>
              <h2>{{ "systems.offline" | t }}</h2>
              <span class="systems-num">{{
                (offline.length === 1 ? "systems.deviceCountOne" : "systems.deviceCount")
                  | t: { count: "" + offline.length }
              }}</span>
            </header>
            <ul class="systems-offline-list">
              @for (machine of offline; track machine.id) {
                <li>
                  <button type="button" class="systems-focus" (click)="store.select(machine.id)">
                    <i
                      class="systems-dot"
                      [attr.data-status]="machine.status"
                      aria-hidden="true"
                    ></i>
                    <span class="text-ellipsis">{{ machine.name }}</span>
                    <span class="systems-num muted">{{ machine.seen }}</span>
                  </button>
                </li>
              }
            </ul>
          </section>
        }
      }
    </div>
  `,
  styleUrls: ["./styles/shared.css", "./styles/panel.css", "./styles/fleet-overview.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsFleetOverview {
  protected readonly store = inject(SystemsStore);
  protected readonly fleet = this.store.fleet;
  protected readonly rangeKey = computed(() => `systems.rangeLong.${this.store.range()}`);
  protected readonly lines = computed((): readonly SystemsChartLine[] => [
    { points: this.fleet().load.points, tone: "load" },
  ]);

  protected readonly iconFor = iconFor;
  protected readonly formatBytes = formatBytes;
  protected readonly formatTimeAgo = formatTimeAgo;
}
