import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { TranscriptSessionSummary } from "@openclaw/gateway-protocol";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { MeetingsStore } from "../state/meetings.store";
import { LiveTag } from "./live-tag";

const SHOWN_PARTICIPANTS = 3;

/** One meeting of the library, a link to it: `<li [appMeetingRow]="meeting">`. */
@Component({
  selector: "li[appMeetingRow]",
  imports: [LiveTag, TranslatePipe],
  template: `
    <a
      #row
      class="transcripts-list__entry meetings-row"
      [class.meetings-row--silent]="!entry().active && entry().utteranceCount === 0"
      [attr.data-selector]="entry().selector"
      [attr.aria-current]="entry().selector === store.selector() ? 'page' : null"
      [href]="store.href(entry().selector)"
      (click)="open($event, row)"
    >
      <span class="meetings-row__title">{{ entry().title || provider() }}</span>
      <span class="meetings-row__meta meetings-row__status">
        <span class="meetings-row__when"
          >{{ provider() }} · <time [attr.datetime]="entry().startedAt">{{ startedAt() }}</time>{{
            duration() ? " · " + duration() : ""
          }}</span
        >
        @if (entry().active) {
          {{ " " }}<app-live-tag>{{ "meetings.inProgress" | t }}</app-live-tag>
        }
      </span>
      <span class="meetings-row__people">
        @if (participants()) {
          <span class="meetings-row__meta meetings-row__participants">{{ participants() }}</span>
        }
        <span class="meetings-row__meta">{{
          "transcripts.savedCount" | t: { count: "" + entry().utteranceCount }
        }}</span>
      </span>
      <span class="meetings-row__overview">{{
        missing() ? (missing() | t) : entry().overview
      }}</span>
    </a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingRow {
  readonly entry = input.required<TranscriptSessionSummary>({ alias: "appMeetingRow" });
  protected readonly store = inject(MeetingsStore);

  protected readonly provider = computed(
    () => this.entry().providerName || this.entry().providerId,
  );
  protected readonly startedAt = computed(() =>
    new Date(this.entry().startedAt).toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
  protected readonly duration = computed(() => {
    const { active, startedAt, stoppedAt } = this.entry();
    if (active || !stoppedAt) return undefined;
    return formatDurationCompact(Math.max(0, Date.parse(stoppedAt) - Date.parse(startedAt)));
  });
  protected readonly participants = computed(() => {
    const { participants } = this.entry();
    const names = participants.slice(0, SHOWN_PARTICIPANTS).join(", ");
    const more = participants.length - SHOWN_PARTICIPANTS;
    return more > 0 ? `${names} +${more}` : names;
  });
  /** What stands in the place of the overview. */
  protected readonly missing = computed(() => {
    const { active, overview, utteranceCount } = this.entry();
    if (utteranceCount === 0) return active ? "meetings.waitingForSpeech" : "meetings.noSpeech";
    if (overview) return "";
    return active ? "meetings.summaryPending" : "meetings.summaryUnavailable";
  });

  protected open(event: MouseEvent, row: HTMLElement): void {
    handleNavigationClick(event, () => this.store.openMeeting(this.entry(), row));
  }
}
