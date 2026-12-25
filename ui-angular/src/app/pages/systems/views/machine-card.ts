import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { SystemsMachineCard } from "../state/systems-fleet-model";
import { formatBytes, formatLoad } from "../state/systems-labels";
import type { SystemsChartLine } from "../state/systems-machine-model";
import { SystemsSeriesChart } from "./series-chart";

const fraction = (used: number | undefined, total: number | undefined) =>
  used !== undefined && total ? Math.min(1, Math.max(0, used / total)) * 100 : 0;

/** One online machine of the overview. The whole card opens it. */
@Component({
  selector: "app-systems-machine-card",
  imports: [IconDirective, SystemsSeriesChart, TranslatePipe],
  template: `
    <button
      type="button"
      class="systems-card systems-focus"
      [attr.data-stale]="card().stale ? '' : null"
      (click)="open.emit()"
    >
      <span class="systems-card__head">
        @if (card().ssh) {
          <span class="systems-tag">{{ "systems.ssh" | t }}</span>
        } @else {
          <i class="systems-dot" [attr.data-status]="card().status" aria-hidden="true"></i>
        }
        <strong class="text-ellipsis">{{ card().name }}</strong>
        @if (card().gateway) {
          <span class="systems-tag">{{ "systems.gateway" | t }}</span>
        }
      </span>
      @if (card().ssh) {
        <span class="systems-card__facts">{{ "systems.sshCommands" | t }}</span>
      } @else {
        <span class="systems-card__chip text-ellipsis">{{ card().chip ?? " " }}</span>
        <span class="systems-card__facts systems-num text-ellipsis">{{ card().facts }}</span>
        <span class="systems-card__busy">
          <span class="systems-card__percent systems-num">{{
            card().busyPercent === undefined ? "—" : card().busyPercent + "%"
          }}</span>
          <span class="systems-num muted">{{
            "systems.busyLoad" | t: { load: formatLoad(card().load) }
          }}</span>
        </span>
        <app-systems-chart
          [label]="'systems.load' | t"
          [lines]="lines()"
          [from]="from()"
          [to]="to()"
          [height]="72"
          [limit]="card().cores"
          [floorMax]="(card().cores ?? 1) * 0.35"
        />
        <span class="systems-card__meters">
          @for (meter of meters(); track meter.tone) {
            <span class="systems-meter">
              <span>{{ meter.label | t }}</span>
              <span class="systems-meter__track" aria-hidden="true">
                <span [attr.data-tone]="meter.tone" [style.width.%]="meter.percent"></span>
              </span>
              <span class="systems-meter__value systems-num">
                @if (meter.tone === "memory") {
                  {{ meter.value }}
                } @else {
                  {{ "systems.free" | t: { value: meter.value } }}
                }
              </span>
            </span>
          }
        </span>
      }
      @if (card().abilities.length) {
        <span class="systems-card__foot">
          @for (ability of card().abilities; track ability.id) {
            @let name = "systems.abilities." + ability.id | t;
            <span [title]="name"
              ><svg [appIcon]="iconFor(ability.icon)" [iconLabel]="name"></svg
            ></span>
          }
        </span>
      }
    </button>
  `,
  styleUrls: ["./styles/shared.css", "./styles/machine-card.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsMachineCardView {
  readonly card = input.required<SystemsMachineCard>();
  readonly from = input.required<number>();
  readonly to = input.required<number>();
  readonly open = output();

  protected readonly iconFor = iconFor;
  protected readonly formatLoad = formatLoad;
  protected readonly lines = computed((): readonly SystemsChartLine[] => [
    { points: this.card().loadPoints, tone: "load" },
  ]);
  protected readonly meters = computed(() => {
    const { memory, disk } = this.card();
    return [
      {
        tone: "memory",
        label: "systems.memoryShort",
        percent: fraction(memory.used, memory.total),
        value: `${formatBytes(memory.used)} / ${formatBytes(memory.total)}`,
      },
      {
        tone: "disk",
        label: "systems.diskShort",
        percent: fraction(disk.used, disk.total),
        value: formatBytes(disk.free),
      },
    ];
  });
}
