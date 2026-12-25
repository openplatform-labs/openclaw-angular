import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import { presenceActivityLabel, type PresenceActivity } from "@ui/lib/presence-users.ts";
import { i18nRevision, t } from "@ui/lib/reactive/i18n.ts";

export type AvatarActivity = PresenceActivity | "offline";

/**
 * A dot at the corner of the avatar inside it: green for active, yellow for idle, a hollow ring
 * when only the connection is known, grey for offline.
 *
 *     <openclaw-avatar-status [activity]="activity()" labelled>
 *       <openclaw-viewer-avatar [user]="person" variant="footer" decorative />
 *     </openclaw-avatar-status>
 *
 * `labelled` names the dot for assistive technology, for places that do not say it in words. The
 * size comes from `--avatar-status-size` and the gap from `--avatar-status-surface`, the colour
 * behind the avatar.
 */
@Component({
  selector: "openclaw-avatar-status",
  template: `
    <ng-content />
    @if (activity(); as activity) {
      <span
        class="dot"
        [attr.data-presence-activity]="activity"
        [attr.role]="labelled() ? 'img' : null"
        [attr.aria-label]="labelled() ? label() : null"
        [attr.aria-hidden]="labelled() ? null : 'true'"
      ></span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      flex: none;
    }

    .dot {
      position: absolute;
      inset-inline-end: -2px;
      bottom: -2px;
      box-sizing: content-box;
      width: var(--avatar-status-size, 6px);
      height: var(--avatar-status-size, 6px);
      border: 2px solid var(--avatar-status-surface, var(--bg));
      border-radius: var(--radius-full);
      background: var(--ok);
    }

    .dot[data-presence-activity="idle"] {
      background: var(--presence-idle);
    }

    .dot[data-presence-activity="unknown"] {
      background: var(--avatar-status-unknown, var(--avatar-status-surface, var(--bg)));
      box-shadow: inset 0 0 0 var(--avatar-status-unknown-line, 1.5px) var(--ok);
    }

    .dot[data-presence-activity="offline"] {
      background: var(--muted);
    }

    /* Without the colours the shape has to tell the states apart. */
    @media (forced-colors: active) {
      .dot {
        border-color: Canvas;
        background: CanvasText;
        forced-color-adjust: none;
      }

      .dot[data-presence-activity="idle"] {
        background: linear-gradient(to top, CanvasText 50%, Canvas 50%);
        box-shadow: inset 0 0 0 1px CanvasText;
      }

      .dot:is([data-presence-activity="unknown"], [data-presence-activity="offline"]) {
        background: Canvas;
        box-shadow: inset 0 0 0 1px CanvasText;
      }

      .dot[data-presence-activity="offline"] {
        box-shadow: inset 0 0 0 1px GrayText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvatarStatus {
  readonly activity = input<AvatarActivity>();
  readonly labelled = input(false, { transform: booleanAttribute });

  protected readonly label = computed(() => {
    i18nRevision();
    const activity = this.activity();
    if (!activity) {
      return "";
    }
    return activity === "offline" ? t("presence.offline") : presenceActivityLabel(activity);
  });
}
