import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { resolveSessionYieldWaitLabel } from "@ui/components/session-leading-indicator.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { SessionGlyph, SessionMessageWaitIcon } from "../../../shared/session-view/session-glyph";
import { SessionIcon } from "../../../shared/session-view/session-icon";

/** A pinned session on the rail: its icon or initials, with a ring while it works. */
@Component({
  selector: "app-rail-session-glyph",
  imports: [SessionGlyph, SessionIcon, SessionMessageWaitIcon],
  template: `
    @let shown = state();
    <app-session-glyph
      [running]="shown.running"
      [runningLabel]="shown.runningLabel"
      [queued]="shown.queued"
      [unread]="session().unread"
    >
      @if (shown.awaitsMessage) {
        <app-session-message-wait-icon />
      } @else if (session().icon; as icon) {
        <app-session-icon inlineGlyph [icon]="icon" />
      } @else {
        <span class="sidebar-rail__monogram" aria-hidden="true">{{ initials() }}</span>
      }
    </app-session-glyph>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RailSessionGlyph {
  readonly session = input.required<SidebarRecentSession>();
  readonly label = input.required<string>();

  protected readonly initials = computed(
    () =>
      (this.label().match(/[\p{L}\p{N}]+/gu) ?? [])
        .slice(0, 2)
        .map((word) => Array.from(word)[0])
        .join("")
        .toUpperCase() || "?",
  );
  protected readonly state = computed(() => {
    const row = this.session();
    const runs = Boolean(row.isRunVisuallyActive ?? row.hasActiveRun);
    const wait = resolveSessionYieldWaitLabel(row.yieldWaitReasons);
    const subagents = (row.subagentSummary?.runningChildCount ?? row.runningChildCount) > 0;
    const awaitsMessage = !runs && Boolean(row.yieldWaitReasons?.includes("message"));
    return {
      awaitsMessage,
      running: runs || (!awaitsMessage && (Boolean(wait) || subagents)),
      runningLabel: !runs && wait ? t(wait) : undefined,
      queued: runs && row.status === "queued" && !subagents,
    };
  });
}
