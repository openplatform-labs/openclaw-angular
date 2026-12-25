import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  input,
  ViewEncapsulation,
} from "@angular/core";
import {
  collectGatewayStatusSamples,
  type GatewayStatusSample,
  type GatewayStatusSnapshot,
} from "@ui/components/gateway-vitals.ts";
import { registerDebugEnglish } from "@ui/i18n/locales/en-debug.ts";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip, type TooltipOptions } from "../../../shared/floating/tooltip.directive";
import { Sparkline } from "../../../shared/ui/sparkline";

registerEnglishCatalog(registerDebugEnglish);

const formatCores = (value: number) => t("debug.overlay.cpuCores", { value: value.toFixed(2) });
const formatMemory = (bytes: number) =>
  t("debug.overlay.memoryMb", { value: String(Math.round(bytes / 1_048_576)) });
const formatDelay = (value: number) => formatDurationCompact(value) ?? "0ms";
const formatPercent = (value: number | undefined) =>
  typeof value === "number" ? `${Math.round(value * 100)}%` : "—";

@Directive()
abstract class GatewayVital {
  /** The latest reading, for the numbers beside the line. */
  readonly status = input.required<GatewayStatusSnapshot>();
  readonly history = input.required<readonly GatewayStatusSample[]>();
  /** As in `app-sparkline`. */
  readonly layout = input<"tile" | "mini" | "row">("tile");
}

/** The processor time of the gateway. The button opens what uses it. */
@Component({
  selector: "app-gateway-cpu-vital",
  imports: [Sparkline, Tooltip, TranslatePipe],
  template: `
    <button
      type="button"
      class="gateway-cpu-trigger"
      [attr.aria-label]="'debug.overlay.cpuBreakdown' | t"
      [appTooltip]="details"
      [appTooltipOptions]="tooltip"
    >
      <app-sparkline
        [layout]="layout()"
        [label]="'debug.overlay.gatewayCpu' | t"
        [sub]="'debug.overlay.gatewayCpuScope' | t"
        [samples]="samples()"
        [format]="formatCores"
        [floorMax]="1"
        [stackColors]="colors"
        [degraded]="degraded()"
      />
    </button>
    <ng-template #details>
      <div class="gateway-cpu-detail">
        <strong>{{ "debug.overlay.cpuBreakdownCurrent" | t }}</strong>
        <p>{{ "debug.overlay.cpuScopeDescription" | t }}</p>
        <dl>
          <div class="gateway-cpu-detail__total">
            <dt>{{ "debug.overlay.gatewayCpuProcess" | t }}</dt>
            <dd>{{ percent(loop()?.cpuCoreRatio) }}</dd>
          </div>
          @for (thread of threads(); track thread.label) {
            <div class="gateway-cpu-detail__thread">
              <dt>
                <span
                  class="gateway-cpu-key"
                  aria-hidden="true"
                  [style.background]="thread.color"
                ></span
                >{{ thread.label | t }}
              </dt>
              <dd>{{ thread.value }}</dd>
            </div>
          }
          <div class="gateway-cpu-detail__host">
            <dt>{{ hostLabel() }}</dt>
            <dd>{{ percent(cpu()?.hostUtilization) }}</dd>
          </div>
          <div>
            <dt>{{ "debug.overlay.loopUtilization" | t }}</dt>
            <dd>{{ percent(loop()?.utilization) }}</dd>
          </div>
        </dl>
      </div>
    </ng-template>
  `,
  styleUrl: "./gateway-vitals.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatewayCpuVital extends GatewayVital {
  protected readonly formatCores = formatCores;
  protected readonly percent = formatPercent;
  protected readonly colors = ["var(--accent-2)", "var(--info)", "var(--muted)"] as const;
  protected readonly tooltip: TooltipOptions = {
    placement: "top-start",
    openOnClick: true,
    pointerThrough: true,
    class: "gateway-cpu-tooltip",
  };

  protected readonly loop = computed(() => this.status().eventLoop);
  protected readonly cpu = computed(() => this.loop()?.cpuBreakdown);
  protected readonly degraded = computed(
    () =>
      this.loop()?.reasons?.some(
        (reason) => reason === "cpu" || reason === "event_loop_utilization",
      ) ?? false,
  );
  protected readonly samples = computed(() =>
    collectGatewayStatusSamples(this.history(), ({ eventLoop }) => {
      const value = eventLoop?.cpuCoreRatio;
      if (value === undefined) return undefined;
      const breakdown = eventLoop?.cpuBreakdown;
      const parts = [
        breakdown?.mainThreadCoreRatio,
        breakdown?.workerCoreRatio,
        breakdown?.otherThreadsCoreRatio,
      ];
      return {
        value,
        secondary: t("debug.overlay.hostShort", {
          value: formatPercent(breakdown?.hostUtilization),
        }),
        stack: parts.every((part): part is number => typeof part === "number") ? parts : undefined,
      };
    }),
  );
  protected readonly threads = computed(() => {
    const cpu = this.cpu();
    const other = cpu?.otherThreadsCoreRatio;
    return [
      {
        label: "debug.overlay.mainThreadCpu",
        value: formatPercent(cpu?.mainThreadCoreRatio),
        color: this.colors[0],
      },
      {
        label: "debug.overlay.workerCpu",
        value: formatPercent(cpu?.workerCoreRatio),
        color: this.colors[1],
      },
      {
        label: "debug.overlay.otherThreadCpu",
        value: `${typeof other === "number" ? "≈" : ""}${formatPercent(other)}`,
        color: this.colors[2],
      },
    ];
  });
  protected readonly hostLabel = computed(() => {
    const count = this.cpu()?.hostCpuCount;
    return count === undefined
      ? t("debug.overlay.hostCpu")
      : t("debug.overlay.hostCpuCount", { count: String(count) });
  });
}

/** The memory of the gateway process. */
@Component({
  selector: "app-gateway-memory-vital",
  imports: [Sparkline, TranslatePipe],
  template: `
    <app-sparkline
      autorange
      [layout]="layout()"
      [label]="'debug.overlay.memory' | t"
      [sub]="heap()"
      [samples]="samples()"
      [format]="formatMemory"
    />
  `,
  styleUrl: "./gateway-vitals.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatewayMemoryVital extends GatewayVital {
  protected readonly formatMemory = formatMemory;
  protected readonly heap = computed(() => {
    const heap = this.status().processMemory?.heapUsedBytes;
    return typeof heap === "number"
      ? t("debug.overlay.heapShort", { value: formatMemory(heap) })
      : "";
  });
  protected readonly samples = computed(() =>
    collectGatewayStatusSamples(this.history(), (status) => status.processMemory?.rssBytes),
  );
}

/** How long the event loop of the gateway keeps work waiting. */
@Component({
  selector: "app-gateway-delay-vital",
  imports: [Sparkline, TranslatePipe],
  template: `
    <app-sparkline
      [layout]="layout()"
      [label]="'debug.overlay.delayP99' | t"
      [sub]="longest()"
      [samples]="samples()"
      [format]="formatDelay"
      [floorMax]="20"
      [degraded]="degraded()"
    />
  `,
  styleUrl: "./gateway-vitals.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatewayDelayVital extends GatewayVital {
  protected readonly formatDelay = formatDelay;
  protected readonly degraded = computed(
    () => this.status().eventLoop?.reasons?.includes("event_loop_delay") ?? false,
  );
  protected readonly longest = computed(() => {
    const longest = this.status().eventLoop?.delayMaxMs;
    return typeof longest === "number"
      ? t("debug.overlay.maxShort", { value: formatDelay(longest) })
      : "";
  });
  protected readonly samples = computed(() =>
    collectGatewayStatusSamples(this.history(), (status) => status.eventLoop?.delayP99Ms),
  );
}
