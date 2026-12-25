import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { formatTimeAgo } from "@ui/lib/format.ts";
import { projectPresenceConnections } from "@ui/lib/presence-connections.ts";
import { presenceViewerActivity, type PresenceViewer } from "@ui/lib/presence-users.ts";
import { getLocale, i18nRevision, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { IpLocation } from "./ip-location";

registerEnglishCatalog(registerActivityEnglish);

/** Whether somebody is online. Pressing it shows the devices they are connected with. */
@Component({
  selector: "app-activity-person-presence",
  imports: [IpLocation, NgTemplateOutlet, Popover, PopoverBody, PopoverTrigger, TranslatePipe],
  template: `
    @if (entries().length > 0) {
      <button
        type="button"
        class="activity-profile__presence-trigger"
        [appPopoverTrigger]="popover"
      >
        <ng-container [ngTemplateOutlet]="summary" />
      </button>
      <app-popover
        #popover
        placement="bottom-start"
        panelClass="activity-profile__connections"
        [label]="'activityFeed.connectionDetails' | t: { count: entries().length.toString() }"
      >
        <ng-template appPopoverBody>
          @for (group of connections(); track $index) {
            <div class="activity-profile__connection">
              <strong>{{
                group.description || group.entry.host || ("activityFeed.unknownConnection" | t)
              }}</strong>
              <span>{{ group.count }}</span>
              <span>{{ group.details }}</span>
              @if (group.entry.ip; as ip) {
                <openclaw-ip-location [ip]="ip" />
              }
              @if (group.lastInput; as text) {
                <span>{{ text }}</span>
              }
            </div>
          }
        </ng-template>
      </app-popover>
    } @else {
      <ng-container [ngTemplateOutlet]="summary" />
    }

    <ng-template #summary>
      <span class="activity-profile__presence-dot" aria-hidden="true"></span>
      <span class="activity-profile__presence-state">{{ label() }}</span>
      @if (localTime(); as time) {
        <span class="activity-profile__presence-divider" aria-hidden="true"></span>
        <span class="activity-profile__presence-time">{{ time }}</span>
      }
    </ng-template>
  `,
  styleUrl: "../styles/presence.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "activity-profile__presence", "[attr.data-presence]": "state()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityPersonPresence {
  readonly person = input.required<PresenceViewer>();
  /** Changes when somebody counts as idle, which happens without a message. */
  readonly revision = input<unknown>();

  private readonly clock = createVisibleTime(60_000);
  protected readonly entries = computed(() => this.person().entries ?? []);
  protected readonly state = computed(() => {
    this.revision();
    return this.entries().length > 0 ? presenceViewerActivity(this.person()) : "offline";
  });
  protected readonly label = computed(() => {
    i18nRevision();
    const now = this.now();
    if (this.state() === "offline") {
      return t("activity.profile.offline");
    }
    const since = Math.min(...this.entries().flatMap((entry) => entry.onlineSince ?? []));
    const last = Math.max(...this.entries().flatMap((entry) => entry.lastActivityAt ?? []));
    if (this.state() === "idle" && Number.isFinite(last)) {
      return t("activity.profile.idleFor", { time: formatTimeAgo(now - last, { suffix: false }) });
    }
    return Number.isFinite(since)
      ? t("activity.profile.onlineFor", { time: formatTimeAgo(now - since, { suffix: false }) })
      : t("activity.profile.online");
  });
  /** What their clock says, when it is not the same as here. */
  protected readonly localTime = computed(() => {
    const timeZone = this.entries().find((entry) => entry.timeZone)?.timeZone;
    if (!timeZone) {
      return undefined;
    }
    const now = this.now();
    const options = { hour: "numeric", minute: "2-digit" } as const;
    try {
      const theirs = new Intl.DateTimeFormat(getLocale(), { ...options, timeZone }).format(now);
      const mine = new Intl.DateTimeFormat(getLocale(), options).format(now);
      return theirs === mine ? undefined : t("activity.profile.localTime", { time: theirs });
    } catch {
      return undefined;
    }
  });
  protected readonly connections = computed(() => {
    i18nRevision();
    return projectPresenceConnections(this.entries()).groups.map(
      ({ description, entry, count }) => ({
        description,
        entry,
        count: t(count === 1 ? "activityFeed.connectionOne" : "activityFeed.connectionMany", {
          count: String(count),
        }),
        details: [entry.host, entry.platform, entry.ip, entry.timeZone].filter(Boolean).join(" · "),
        lastInput:
          typeof entry.lastInputSeconds === "number"
            ? t("activityFeed.lastInput", {
                time: formatTimeAgo(entry.lastInputSeconds * 1000, { suffix: false }),
              })
            : undefined,
      }),
    );
  });

  /** Read when something changed too: the clock alone is up to a minute behind. */
  private now(): number {
    this.clock();
    this.revision();
    return Date.now();
  }
}
