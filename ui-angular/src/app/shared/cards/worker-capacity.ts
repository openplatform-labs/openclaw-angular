import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { registerWorkerCapacityEnglish } from "@ui/i18n/locales/en-worker-capacity.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../carbon/icon.directive";
import { iconFor } from "../ui/icons";
import { CapacityMeter, type CapacityMeterTone } from "./capacity-meter";

registerEnglishCatalog(registerWorkerCapacityEnglish);

const EXEC_SERVER = "codex.exec-server";
const EXEC_SERVER_STDIO = "codex.exec-server.stdio.v1";

export type WorkerCapacityInput = {
  readonly workerSlots?: { readonly available: number; readonly total: number };
  readonly capabilities?: readonly string[];
  readonly commands?: readonly string[];
  /** The device did not answer, so the slots in use are not known. */
  readonly unavailable: boolean;
};

export type WorkerCapacityState = {
  readonly label: string;
  /** For the tooltip of the row. Missing when there is nothing to tell. */
  readonly title?: string;
  /** Without slots the device only runs Codex. */
  readonly slots?: {
    readonly total: number;
    readonly used: number | null;
    readonly tone: CapacityMeterTone;
  };
};

/**
 * What a device can take on, or undefined when it does not say. Its texts follow the language, so
 * read it in a computed value or a template.
 */
export function workerCapacity(params: WorkerCapacityInput): WorkerCapacityState | undefined {
  const { workerSlots, capabilities, commands, unavailable } = params;
  if (workerSlots) {
    const { available, total } = workerSlots;
    if (unavailable) {
      const label = t("capacityMeter.unavailable");
      return { label, slots: { total, used: null, tone: "stale" } };
    }
    const used = total - available;
    const label = t("capacityMeter.workerSlots", { used: String(used), total: String(total) });
    return { label, title: label, slots: { total, used, tone: available ? "accent" : "warn" } };
  }
  const runsCodex =
    capabilities?.some((name) => name === EXEC_SERVER || name === EXEC_SERVER_STDIO) ||
    commands?.includes(EXEC_SERVER_STDIO);
  if (!runsCodex) {
    return undefined;
  }
  const label = t("capacityMeter.execHost");
  return { label, title: label };
}

/** Draws what `workerCapacity()` returned: `<app-worker-capacity [capacity]="capacity" />`. */
@Component({
  selector: "app-worker-capacity",
  imports: [CapacityMeter, IconDirective],
  template: `
    @let state = capacity();
    @if (state.slots; as slots) {
      <app-capacity-meter [value]="slots" [tone]="slots.tone" [label]="state.label" />
    } @else {
      <svg [appIcon]="terminal"></svg>
      {{ state.label }}
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      gap: 4px;
      align-items: center;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      white-space: nowrap;
    }

    svg {
      display: block;
      width: 12px;
      height: 12px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkerCapacity {
  readonly capacity = input.required<WorkerCapacityState>();
  protected readonly terminal = iconFor("terminal");
}
