import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { SessionAttentionIcon } from "./session-attention-icon";
import { SessionCssIcon } from "./session-css-icon";
import { SessionGlyph, type SessionRunVisibility } from "./session-glyph";
import { SessionUnreadDot } from "./session-unread-dot";
import { summarizeTeamSessionSlots } from "./team-session-slots";

/** What a team of sessions needs: how many there are, what is unread, and the most urgent state. */
@Component({
  selector: "app-team-session-slots",
  imports: [SessionAttentionIcon, SessionCssIcon, SessionGlyph, SessionUnreadDot, TranslatePipe],
  template: `
    @let state = summary();
    @let counts = !statusOnly() && (childCount() > 0 || state.unread > 0);
    @if (counts || hasState()) {
      <span class="sidebar-session-team-state">
        @if (counts) {
          <span class="sidebar-session-team-state__counts">
            @if (childCount() > 0) {
              <span
                class="sidebar-child-session-toggle__count"
                role="img"
                [attr.aria-label]="('sessionsView.childSessions' | t) + ': ' + childCount()"
              >
                <i [appSessionCssIcon]="'gitFork'"></i>{{ childCount() }}
              </span>
            }
            @if (state.unread === 1) {
              <span class="session-unread-dot" [attr.title]="'sessionsView.unread' | t"></span>
            } @else if (state.unread > 1) {
              <span
                class="sidebar-agent-roster__unread"
                role="img"
                [attr.aria-label]="'sessionsView.unread' | t"
                [attr.title]="'sessionsView.unread' | t"
                >{{ state.unread }}</span
              >
            }
          </span>
        }
        @if (hasState()) {
          <span class="sidebar-session-team-state__status">
            @if (state.attention.kind !== "none") {
              <app-session-attention-icon [attention]="state.attention" />
            } @else if (state.failed) {
              <span
                class="sidebar-session-team-state__failure"
                role="img"
                [attr.aria-label]="'sessionsView.statusFailed' | t"
              >
                <i [appSessionCssIcon]="'alertTriangle'"></i>
              </span>
            } @else if (groupConflicts()) {
              <span
                role="img"
                [attr.aria-label]="
                  'sessionsView.cloudWorkerDescendantConflicts'
                    | t: { count: '' + groupConflicts() }
                "
              >
                <i [appSessionCssIcon]="'globe'"></i>
              </span>
            } @else {
              <app-session-glyph
                bare
                running
                [queued]="state.active === state.queued"
                [runVisibility]="runVisibility()"
              />
            }
          </span>
        }
      </span>
    }
  `,
  styleUrl: "./styles/team-session-slots.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamSessionSlots {
  readonly rows = input.required<readonly SidebarRecentSession[]>();
  /** The children are not listed below their rows, so that each row speaks for them. */
  readonly includeChildren = input(false, { transform: booleanAttribute });
  readonly childCount = input(0);
  readonly groupConflicts = input<number>();
  readonly runVisibility = input<SessionRunVisibility>();
  /** Without the counts and without the ring of a running session. */
  readonly statusOnly = input(false, { transform: booleanAttribute });

  protected readonly summary = computed(() =>
    summarizeTeamSessionSlots(this.rows(), this.includeChildren()),
  );
  protected readonly hasState = computed(() => {
    const { attention, failed, active } = this.summary();
    return (
      attention.kind !== "none" ||
      failed ||
      Boolean(this.groupConflicts()) ||
      (!this.statusOnly() && active > 0)
    );
  });
}
