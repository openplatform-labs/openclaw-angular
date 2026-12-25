import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerMeetingsEnglish } from "@ui/i18n/locales/en-meetings.ts";
import { registerTranscriptsEnglish } from "@ui/i18n/locales/en-transcripts.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TRANSCRIPT_QUERY_LIMIT } from "@ui/pages/meetings/route-state.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { HubPageHeader } from "../../shared/settings-kit/hub-page-header";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { MeetingsFocus } from "./state/meetings-focus";
import { MeetingsStore } from "./state/meetings.store";
import { MeetingFilters } from "./view/meeting-filters";
import { MeetingLibrary } from "./view/meeting-library";
import { MeetingReaderView } from "./view/meeting-reader-view";
import { MeetingsActions } from "./view/meetings-actions";
import { MeetingsLoading } from "./view/meetings-loading";
import { meetingsPhone } from "./view/meetings-phone";

registerEnglishCatalog(registerTranscriptsEnglish);
registerEnglishCatalog(registerMeetingsEnglish);

/** The library of recorded meetings, and beside it the notes and the speech of the open one. */
@Component({
  selector: "app-meetings-page",
  imports: [
    HubPageHeader,
    InlineAlert,
    MeetingFilters,
    MeetingLibrary,
    MeetingReaderView,
    MeetingsActions,
    MeetingsLoading,
    TranslatePipe,
  ],
  providers: [MeetingsFocus, MeetingsStore],
  template: `
    <section class="transcripts-workspace">
      <app-hub-page-header active="meetings" docsUrl="https://docs.openclaw.ai/cli/transcripts">
        <app-meetings-actions data-header-action [phone]="phone()" />
      </app-hub-page-header>
      @switch (store.connection()) {
        @case ("connecting") {
          <app-meetings-loading [label]="'meetings.loadingMeetings' | t" />
        }
        @case ("unavailable") {
          <app-inline-alert class="transcripts-notice" tone="warning">{{
            "transcripts.disconnected" | t
          }}</app-inline-alert>
        }
        @default {
          @if (store.allowed()) {
            <div
              class="transcripts-layout"
              [class.transcripts-layout--selected]="store.selector() !== ''"
            >
              <section
                class="transcripts-library"
                tabindex="-1"
                [attr.aria-label]="'transcripts.library' | t"
                [attr.aria-busy]="store.listRead.pending() ? 'true' : 'false'"
              >
                <app-meeting-filters />
                @if (store.queryTooLong()) {
                  <p id="transcript-query-length-error" role="alert">
                    {{ "transcripts.queryTooLong" | t: { limit } }}
                  </p>
                } @else {
                  <app-meeting-library />
                }
              </section>
              @if (store.selector()) {
                <app-meeting-reader />
              }
            </div>
          } @else {
            <app-inline-alert
              class="transcripts-notice"
              tone="danger"
              [heading]="'transcripts.forbidden' | t"
              >{{ "transcripts.forbiddenHint" | t }}</app-inline-alert
            >
          }
        }
      }
    </section>
  `,
  styleUrl: "./meetings.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingsPage {
  readonly routeId = input.required<string>();
  protected readonly store = inject(MeetingsStore);
  protected readonly phone = meetingsPhone();
  protected readonly limit = String(TRANSCRIPT_QUERY_LIMIT);

  constructor() {
    // The page shows by itself what loads and what failed, and keeps the rest.
    const status = computed((): RoutePageStatus => ({ kind: "ready" }));
    inject(ROUTE_PAGE).connect({ status, reload: () => this.store.refresh() });
  }
}
