import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { i18nRevision, t } from "@ui/lib/reactive/i18n.ts";
import { isSessionRunStateActive } from "@ui/lib/session-run-state.ts";
import {
  endedWithoutFinishing,
  isUnfinishedSubagent,
} from "@ui/pages/chat/chat-spawned-subagent.ts";
import type { SubagentsPanelRow } from "@ui/pages/chat/subagents-panel-data.ts";
import { ElapsedTime } from "../../../shared/ui/elapsed-time";

type Session = SubagentsPanelRow["session"];

/** Undefined while nobody knows how long the subagent worked. */
export function hasSubagentElapsed(session: Session): boolean {
  return (
    session.runtimeMs != null ||
    (session.startedAt != null && (isSessionRunStateActive(session) || session.endedAt != null))
  );
}

/** How long a subagent works or worked, counting while it does. */
@Component({
  selector: "app-subagent-elapsed",
  imports: [ElapsedTime],
  template: `
    @if (range(); as range) {
      <app-elapsed-time
        [startMs]="range.startMs"
        [endMs]="range.endMs"
        [includeSeconds]="includeSeconds()"
      />
    } @else {
      <ng-container>{{ text() }}</ng-container>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentElapsed {
  readonly session = input.required<Session>();
  readonly includeSeconds = input(false);

  protected readonly range = computed(() => {
    const session = this.session();
    const active = isSessionRunStateActive(session);
    if (session.runtimeMs != null) {
      return active && session.runtimeSampledAt != null
        ? { startMs: session.runtimeSampledAt - session.runtimeMs, endMs: null }
        : undefined;
    }
    return hasSubagentElapsed(session)
      ? { startMs: session.startedAt, endMs: active ? null : session.endedAt }
      : undefined;
  });
  protected readonly text = computed(() => {
    i18nRevision();
    const { runtimeMs } = this.session();
    return runtimeMs == null
      ? ""
      : formatDurationCompact(runtimeMs, { includeSeconds: this.includeSeconds() });
  });
}

/** It waits for its own subagents or for work in the background. */
export function pausedSubagentStatus(row: Session): string | undefined {
  const background = Boolean(row.backgroundProcessCount);
  return row.subagentRunState === "paused" && (background || !row.hasActiveSubagentRun)
    ? t(`chat.handoffSessionStatus.${background ? "background" : "paused"}`)
    : undefined;
}

export const isUnfinishedRow = ({ session }: SubagentsPanelRow) =>
  session.status === "queued" || isUnfinishedSubagent(session);

export type SubagentGroup = "active" | "waiting" | "done" | "stopped" | "failed";

export function subagentGroup({ session }: SubagentsPanelRow): SubagentGroup {
  if (session.status === "queued") {
    return "waiting";
  }
  return isSessionRunStateActive(session)
    ? "active"
    : isUnfinishedSubagent(session)
      ? "waiting"
      : (endedWithoutFinishing(session) ?? "done");
}

/** How many tools it called. Undefined while that is unknown. */
export function subagentCalls({ callCount }: SubagentsPanelRow): string | undefined {
  return (
    callCount &&
    t(
      !callCount.exact
        ? "chat.subagentsPanel.callsAtLeast"
        : callCount.count === 1
          ? "chat.subagentsPanel.callsOne"
          : "chat.subagentsPanel.callsMany",
      { count: String(callCount.count) },
    )
  );
}
