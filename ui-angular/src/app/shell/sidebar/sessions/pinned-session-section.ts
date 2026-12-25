import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { sidebarPinnedSessionRows } from "@ui/components/app-sidebar-session-types.ts";
import { nextSessionSnoozeWakeAt } from "@ui/lib/sessions/session-snooze.ts";
import { createTimeout } from "../../../core/adapters/timers";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import {
  ownerReader,
  type RenderableSessionSection,
  type SessionListHost,
} from "./session-list-host";
import { SessionSection } from "./session-section";

const LONGEST_TIMEOUT_MS = 2_147_483_647;

/** The pinned sessions, above all others. A snoozed one comes back when its time is over. */
@Component({
  selector: "app-pinned-session-section",
  imports: [SessionSection],
  template: `
    @if (section(); as section) {
      <div class="sidebar-recent-sessions sidebar-recent-sessions--pinned">
        <app-session-section [host]="host()" [section]="section" />
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PinnedSessionSection {
  readonly host = input.required<SessionListHost>();

  private readonly pinWindow = ownerReader(
    this.host,
    () => undefined,
  )(({ gatewayPinWindow }) => gatewayPinWindow);
  /** Snooze times are those of the Gateway, so its clock continues from its last answer. */
  private readonly sampled = computed(() => ({ result: this.pinWindow(), at: performance.now() }));
  private readonly read = ownerReader(this.host, this.sampled);
  private readonly snoozed = this.read(
    (owner) =>
      owner.gatewayPinTime === undefined &&
      nextSessionSnoozeWakeAt(owner.sidebarZone().sessionRows.values(), Date.now()) !== null,
  );
  private readonly time = createVisibleTime(1_000, { active: this.snoozed });
  private readonly pins = this.read(({ gatewayPinTime, sessionDataContext }) => ({
    gatewayTime: gatewayPinTime,
    archiveVisibility: (key: string) => sessionDataContext?.sessions.archiveVisibility(key),
  }));
  protected readonly section = computed((): RenderableSessionSection | undefined => {
    const { gatewayTime, archiveVisibility } = this.pins();
    const now = gatewayTime ?? this.time();
    const rows = sidebarPinnedSessionRows(this.host().zone(), archiveVisibility, now);
    return rows.length === 0
      ? undefined
      : {
          id: "pinned",
          rows,
          totalRowCount: rows.length,
          visibleRowCount: this.collapsed() ? 0 : rows.length,
          visibleLimit: rows.length,
          collapsedVisibleRowCount: rows.length,
          renderHeader: true,
        };
  });
  private readonly collapsed = this.read(({ collapsedSessionSections }) =>
    collapsedSessionSections.has("pinned"),
  );

  constructor() {
    const wakeDelay = this.read((owner, { result, at }) => {
      if (!result) {
        return undefined;
      }
      const zone = owner.sidebarZone();
      const listed = new Set(result.sessions.map((row) => row.key));
      const outside = zone.entries.flatMap((entry) => {
        const row =
          entry.type === "session" && !entry.rail && !listed.has(entry.key)
            ? zone.sessionRows.get(entry.key)
            : undefined;
        return row && !row.archived ? [row] : [];
      });
      const wake = nextSessionSnoozeWakeAt(outside, result.ts);
      // The list itself ends the others: the Gateway says when it is out of date.
      if (
        wake === null ||
        (result.activityExpiresAt !== undefined && result.activityExpiresAt + 1 <= wake)
      ) {
        return undefined;
      }
      const passed = performance.now() - at;
      return Math.min(LONGEST_TIMEOUT_MS, Math.max(0, wake - result.ts - passed));
    });
    createTimeout(() => this.host().owner.sessionData.wakeSidebarSessions(), wakeDelay);
  }
}
