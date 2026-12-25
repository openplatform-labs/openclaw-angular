import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { TranscriptsGetResult } from "@openclaw/gateway-protocol";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { MarkdownView } from "../../../shared/content-views/markdown-view";
import { meetingNotes } from "../state/meeting-notes";
import { MeetingsStore } from "../state/meetings.store";
import { MeetingsLoading } from "./meetings-loading";
import { dateAndTime } from "./source-times";

/** The notes of the meeting, or why there are none. */
@Component({
  selector: "app-meeting-summary",
  imports: [MarkdownView, MeetingsLoading, TranslatePipe],
  template: `
    <section
      class="transcripts-summary"
      [attr.aria-busy]="store.reader.generating() ? 'true' : 'false'"
    >
      @if (page().summary) {
        @if (page().session.active) {
          <p class="transcripts-caption" role="status">{{ "meetings.liveSummaryHint" | t }}</p>
        }
        <p class="transcripts-caption">{{ origin() }}</p>
        @if (notes(); as notes) {
          <app-markdown-view
            class="meetings-notes"
            variant="document"
            [source]="notes"
            [options]="{ remoteImages: false }"
          />
        }
        <p class="transcripts-caption">{{ "transcripts.summaryHint" | t }}</p>
      } @else if (store.reader.generating()) {
        <app-meetings-loading [label]="'transcripts.generatingSummary' | t" />
      } @else {
        <p role="status">{{ missing() | t }}</p>
      }
    </section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingSummary {
  readonly page = input.required<TranscriptsGetResult>();
  protected readonly store = inject(MeetingsStore);
  protected readonly notes = computed(() => meetingNotes(this.page()));

  /** Who wrote the notes, and when. */
  protected readonly origin = computed(() => {
    const summary = this.page().summary;
    const written = t("transcripts.generatedAt", { time: dateAndTime(summary?.generatedAt) });
    if (!summary?.source) return written;
    const source =
      summary.source === "model" ? "transcripts.modelNotes" : "transcripts.heuristicNotes";
    return [t(source), summary.model, written].filter(Boolean).join(" · ");
  });
  protected readonly missing = computed(() => {
    const { active, utteranceCount } = this.page().session;
    if (utteranceCount > 0) return "transcripts.noSummary";
    return active ? "meetings.waitingForSpeech" : "meetings.noSpeech";
  });
}
