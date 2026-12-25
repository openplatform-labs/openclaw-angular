import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SidebarOnlineCount } from "@ui/components/sidebar-online-order.ts";
import {
  presenceActivityLabel,
  presenceViewerActivity,
  presenceViewerLabel,
  type PresenceViewer,
} from "@ui/lib/presence-users.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { presenceUserKey } from "@openclaw-src/shared/presence-user.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ViewerAvatar } from "../../../shared/identity/viewer-avatar";
import { SessionRunSpinner } from "../../../shared/session-view/session-run-spinner";
import { iconFor } from "../../../shared/ui/icons";

/**
 * Who a row of the people list stands for, and how many sessions they have. The tag is a link to
 * their activity, or a button when the Gateway does not know them. It opens the card of the person.
 */
@Component({
  selector: "a[appOnlinePerson], button[appOnlinePerson]",
  imports: [IconDirective, SessionRunSpinner, TranslatePipe, ViewerAvatar],
  template: `
    <span class="sidebar-online__avatar" aria-hidden="true">
      <openclaw-viewer-avatar decorative variant="footer" [user]="user()" />
    </span>
    <span class="sidebar-online__person-name">
      <span class="sidebar-online__person-label">{{ name() }}</span>
    </span>
    @if (workload(); as workload) {
      @if (workload.open > 0 || workload.running > 0) {
        <span class="sidebar-online__counts" aria-hidden="true">
          @if (workload.running > 0) {
            <span
              class="sidebar-online__running"
              data-session-count="running"
              [attr.title]="'presence.sessions.runningCount' | t: { count: '' + workload.running }"
            >
              <span class="session-run-spinner"></span>
              <span class="sidebar-online__count">{{ workload.running }}</span>
            </span>
          }
          @if (workload.open > 0) {
            <span
              class="sidebar-online__open"
              data-session-count="open"
              [attr.title]="'presence.sessions.openCount' | t: { count: '' + workload.open }"
            >
              <span class="sidebar-online__open-icon"><svg [appIcon]="openIcon"></svg></span>
              <span class="sidebar-online__count">{{ workload.open }}</span>
            </span>
          }
        </span>
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-online__person",
    "data-person-card": "",
    "data-person-card-trigger": "",
    "aria-haspopup": "dialog",
    "aria-expanded": "false",
    "[attr.data-person-card-key]": "key()",
    "[attr.data-online-user-id]": "user().id",
    "[attr.data-presence-activity]": "activity()",
    "[attr.aria-label]": "label()",
    "[attr.aria-description]": "description()",
    "[attr.title]": "workload() ? null : unavailable()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnlinePersonContent {
  readonly user = input.required<PresenceViewer>();
  /** Null while the Gateway does not say. */
  readonly workload = input.required<SidebarOnlineCount | null>();
  /** The tag is a link. */
  readonly linked = input(false);

  protected readonly openIcon = iconFor("messageCircle");
  protected readonly key = computed(() => presenceUserKey(this.user()));
  protected readonly name = computed(() => presenceViewerLabel(this.user()));
  protected readonly unavailable = computed(() => t("presence.sessions.unavailable"));
  protected readonly label = computed(() =>
    t(this.linked() ? "presence.card.ariaLabel" : "presence.card.details", { name: this.name() }),
  );

  // Someone who does nothing becomes idle with the time, so this is not kept.
  protected activity() {
    const user = this.user();
    return user.entries?.length === 0 ? "offline" : presenceViewerActivity(user);
  }

  protected description(): string {
    const activity = this.activity();
    const workload = this.workload();
    const presence =
      activity === "offline" ? t("presence.offline") : presenceActivityLabel(activity);
    const sessions = workload
      ? t("presence.sessions.counts", {
          open: String(workload.open),
          running: String(workload.running),
        })
      : this.unavailable();
    return `${presence} · ${sessions}`;
  }
}
