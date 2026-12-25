import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import {
  resolveSessionRowBadges,
  type SessionRowBadgesParams,
} from "@ui/components/session-row-badge-presentation.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { SessionCssIcon } from "./session-css-icon";

export type { SessionRowBadgesParams };

/**
 * What a session has besides its title: pull requests, approvals, drafts, its machine. Give it one
 * object, which may be a whole row: `[session]="{ ...row, pullRequest: pullRequest() }"`.
 */
@Component({
  selector: "app-session-row-badges",
  imports: [SessionCssIcon],
  template: `
    @if (badges().length) {
      <span class="session-row-badges">
        @for (badge of badges(); track $index) {
          <span
            class="session-row-badge"
            role="img"
            [class]="'session-row-badge--' + badge.modifier"
            [attr.title]="badge.label"
            [attr.aria-label]="badge.label"
            [attr.data-pull-request-state]="badge.pullRequestState"
            [attr.data-placement-state]="badge.placementState"
            [attr.data-disk-space-status]="badge.diskSpaceStatus"
            [attr.data-workspace-conflicts]="badge.workspaceConflictCount || null"
          >
            <i [appSessionCssIcon]="badge.icon" [size]="14" [stroke]="1.6"></i>
            @if (badge.countLabel ?? (badge.count || ""); as count) {
              <span aria-hidden="true">{{ count }}</span>
            }
          </span>
        }
      </span>
    }
  `,
  styles: `
    .session-row-badges {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex: 0 0 auto;
      color: color-mix(in srgb, var(--muted) 82%, var(--sidebar-bg, var(--bg)));
    }

    .session-row-badge {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 11px;
      font-weight: 500;
      font-variant-numeric: tabular-nums lining-nums;
    }

    .session-row-badge--attention,
    .session-row-badge--approval {
      color: var(--warn);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionRowBadges {
  readonly session = input.required<SessionRowBadgesParams>();
  protected readonly badges = computed(() => resolveSessionRowBadges(this.session(), t));
}
