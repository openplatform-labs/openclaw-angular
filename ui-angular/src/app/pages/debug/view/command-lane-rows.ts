import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerDebugEnglish } from "@ui/i18n/locales/en-debug.ts";
import type { CommandLaneDiagnostics } from "@ui/lib/gateway-diagnostics.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";

registerEnglishCatalog(registerDebugEnglish);

type Lane = CommandLaneDiagnostics["lanes"][number];

const EMPTY = "—";

function describeLane(lane: Lane) {
  const perSession = lane.concurrencyScope === "session";
  return {
    name: lane.lane,
    active: perSession
      ? t("debug.lanes.activePerSession", {
          active: String(lane.activeCount),
          limit: String(lane.maxConcurrent),
        })
      : `${lane.activeCount}/${lane.maxConcurrent}`,
    queued: lane.queuedCount,
    group: lane.group ? `${lane.group} · ${lane.groupActive ?? 0}/${lane.groupBudget ?? 0}` : "",
    blocked: lane.blockedBy ?? EMPTY,
    saturated: perSession
      ? (lane.saturatedLaneCount ?? 0) > 0
      : lane.activeCount >= lane.maxConcurrent,
  };
}

/**
 * One row for each queue of commands, and one for the queues of all sessions together. `compact`
 * leaves out the group.
 */
@Component({
  selector: "tbody[appCommandLaneRows]",
  imports: [TranslatePipe],
  template: `
    @for (row of rows(); track row.name) {
      <tr
        class="command-lane-row"
        [class.command-lane-row--saturated]="row.saturated"
        [class.command-lane-row--queued]="row.queued > 0"
      >
        <td class="mono command-lane-row__name" [attr.data-label]="'debug.lanes.lane' | t">
          {{ row.name }}
        </td>
        <td class="mono" [attr.data-label]="'debug.lanes.active' | t">{{ row.active }}</td>
        <td class="mono" [attr.data-label]="'debug.lanes.queued' | t">{{ row.queued }}</td>
        @if (!compact()) {
          <td [attr.data-label]="'debug.lanes.group' | t">{{ row.group }}</td>
        }
        <td class="mono" [attr.data-label]="'debug.lanes.blocked' | t">{{ row.blocked }}</td>
      </tr>
    }
    @if (dynamic(); as sessions) {
      <tr
        class="command-lane-row command-lane-row--dynamic"
        [class.command-lane-row--queued]="sessions.queuedCount > 0"
      >
        <td class="mono command-lane-row__name" [attr.data-label]="'debug.lanes.lane' | t">
          {{ "debug.lanes.sessionLanes" | t: { count: "" + sessions.laneCount } }}
        </td>
        <td class="mono" [attr.data-label]="'debug.lanes.active' | t">
          {{ sessions.activeCount }}
        </td>
        <td class="mono" [attr.data-label]="'debug.lanes.queued' | t">
          {{ sessions.queuedCount }}
        </td>
        @if (!compact()) {
          <td [attr.data-label]="'debug.lanes.group' | t"></td>
        }
        <td class="mono" [attr.data-label]="'debug.lanes.blocked' | t">{{ empty }}</td>
      </tr>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandLaneRows {
  readonly lanes = input.required<CommandLaneDiagnostics["lanes"]>();
  readonly dynamic = input.required<CommandLaneDiagnostics["dynamic"]>();
  readonly compact = input(false, { transform: flag });

  protected readonly empty = EMPTY;
  protected readonly rows = computed(() => this.lanes().map(describeLane));
}
