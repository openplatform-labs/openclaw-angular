import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from "@angular/core";
import chevron from "@carbon/icons/es/chevron--right/16.js";
import type { TranscriptSessionSummary } from "@openclaw/gateway-protocol";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { DocsLink } from "../../../shared/settings-kit/links";
import { MeetingsStore } from "../state/meetings.store";
import { MeetingRow } from "./meeting-row";
import { MeetingsLoading } from "./meetings-loading";
import { MeetingsReadError } from "./read-error";

type Meetings = readonly TranscriptSessionSummary[];

/** The meetings of this page of the library, by day. */
@Component({
  selector: "app-meeting-library",
  imports: [
    CdsButton,
    DocsLink,
    IconDirective,
    MeetingRow,
    MeetingsLoading,
    MeetingsReadError,
    PanelEmptyState,
    TranslatePipe,
  ],
  template: `
    @if (store.listError(); as error) {
      <app-meetings-read-error
        [error]="error"
        [busy]="store.listRead.requested()"
        (retry)="store.refresh()"
      />
    }
    @if (store.list(); as list) {
      @if (days().length > 0) {
        <section class="meetings-timeline" [attr.aria-label]="'meetings.listLabel' | t">
          @for (day of days(); track day.name) {
            <section class="meetings-day">
              <h2>{{ day.name }}</h2>
              <ol class="transcripts-list">
                @for (entry of day.meetings; track entry.selector) {
                  <li [appMeetingRow]="entry"></li>
                }
              </ol>
            </section>
          }
        </section>
      } @else if (!store.listError()) {
        <app-panel-empty-state
          class="meetings-empty"
          presentation="desktop"
          [headingLevel]="2"
          [heading]="(store.filtered() ? 'meetings.noResults' : 'meetings.emptyTitle') | t"
          [description]="'transcripts.emptyHint' | t"
        >
          <app-docs-link data-panel-action [url]="docsUrl">{{ "meetings.docs" | t }}</app-docs-link>
        </app-panel-empty-state>
      }
      @if (store.paged() || list.nextCursor) {
        <nav class="transcripts-actions" [attr.aria-label]="'transcripts.pagination' | t">
          @if (store.paged()) {
            <cds-button kind="tertiary" size="sm" (click)="store.openPage(null)">{{
              "transcripts.firstPage" | t
            }}</cds-button>
          }
          @if (list.nextCursor; as cursor) {
            <cds-button kind="tertiary" size="sm" (click)="store.openPage(cursor)">
              <span>{{ "transcripts.nextPage" | t }}</span>
              <svg slot="icon" [appIcon]="chevron"></svg>
            </cds-button>
          }
        </nav>
      }
    } @else if (!store.listError()) {
      <app-meetings-loading [label]="'meetings.loadingMeetings' | t" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingLibrary {
  protected readonly store = inject(MeetingsStore);
  protected readonly chevron = chevron;
  protected readonly docsUrl = "https://docs.openclaw.ai/cli/transcripts";

  /** Meetings that did not change stay the same objects, so that the reads every few seconds are cheap. */
  private readonly meetings = linkedSignal<Meetings, Meetings>({
    source: () => this.store.list()?.sessions ?? [],
    computation: (next, previous) => keepUnchanged(next, previous?.value ?? []),
  });
  protected readonly days = computed(() =>
    [
      ...Map.groupBy(this.meetings(), ({ startedAt }) =>
        new Date(startedAt).toLocaleDateString(undefined, {
          year: "numeric",
          month: "long",
          day: "numeric",
        }),
      ),
    ].map(([name, meetings]) => ({ name, meetings })),
  );
}

function keepUnchanged(next: Meetings, previous: Meetings): Meetings {
  const known = new Map(previous.map((meeting) => [meeting.selector, meeting]));
  const kept = next.map((meeting) => {
    const before = known.get(meeting.selector);
    return before && JSON.stringify(before) === JSON.stringify(meeting) ? before : meeting;
  });
  const same = kept.length === previous.length && kept.every((entry, i) => entry === previous[i]);
  return same ? previous : kept;
}
