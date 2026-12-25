import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import searchIcon from "@carbon/icons/es/search/16.js";
import type { TranscriptsGetResult } from "@openclaw/gateway-protocol";
import { orderTranscriptSpeech } from "@openclaw-src/shared/transcript-speech-order.ts";
import { isComposingKeyboardEvent, recordCompositionEnd } from "@ui/lib/ime.ts";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SearchField } from "../../../shared/ui/search-field";
import { MeetingsStore } from "../state/meetings.store";
import { MeetingsLoading } from "./meetings-loading";
import { dateAndTime, timeOfDay } from "./source-times";

type Utterance = NonNullable<TranscriptsGetResult["utterances"]>[number];
type Turn = {
  readonly sequence: number;
  readonly text: string;
  readonly speaker: string | undefined;
  readonly at: string | undefined;
  readonly time: string;
  readonly timeLabel: string;
};

/** What was said, with a search over the whole transcript. */
@Component({
  selector: "app-meeting-transcript",
  imports: [CdsButton, IconDirective, MeetingsLoading, SearchField, TranslatePipe],
  template: `
    <form
      class="transcripts-search"
      role="search"
      (submit)="submit($event)"
      (compositionend)="recordCompositionEnd($event)"
      (keydown.enter)="submitByKey($event)"
    >
      <app-search-field
        [label]="'transcripts.searchWithin' | t"
        [query]="store.drafts().find"
        (queryChange)="store.setDraft('find', $event)"
      />
      <cds-button kind="tertiary" size="md" (click)="store.findInTranscript()">
        <span>{{ "transcripts.search" | t }}</span>
        <svg slot="icon" [appIcon]="searchIcon"></svg>
      </cds-button>
      @if (store.find()) {
        <cds-button kind="ghost" size="md" (click)="store.clearFind()">{{
          "transcripts.clearSearch" | t
        }}</cds-button>
      }
    </form>
    @if (store.find(); as query) {
      <p class="transcripts-caption" role="status">
        {{ "transcripts.searchResults" | t: { query } }}
      </p>
    }
    <ol class="transcripts-utterances">
      @for (turn of turns(); track turn.sequence) {
        <li>
          <div class="transcripts-utterance__byline">
            <strong [attr.title]="turn.speaker ?? null"
              ><bdi>{{ turn.speaker ?? ("transcripts.unknownSpeaker" | t) }}</bdi></strong
            >
            <time
              [attr.datetime]="turn.at ?? null"
              [attr.title]="turn.timeLabel"
              [attr.aria-label]="turn.timeLabel"
              >{{ turn.time }}</time
            >
          </div>
          <p>{{ turn.text }}</p>
        </li>
      }
    </ol>
    @if (store.reader.lastPage(); as page) {
      @if (turns().length === 0 && !store.readerError()) {
        <p role="status">{{ nothing(page) | t }}</p>
      }
      @if (store.readerPending() && page.nextCursor) {
        <app-meetings-loading [label]="'meetings.loadingTranscript' | t" />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingTranscript {
  protected readonly store = inject(MeetingsStore);
  protected readonly searchIcon = searchIcon;
  protected readonly recordCompositionEnd = recordCompositionEnd;

  /** A long meeting has thousands of turns. Only new ones are formatted, for each language anew. */
  private readonly known = computed(() => {
    getLocale();
    return new WeakMap<Utterance, Turn>();
  });
  protected readonly turns = computed(() => {
    const known = this.known();
    return orderTranscriptSpeech(
      this.store.reader.pages().flatMap(({ utterances }) => utterances ?? []),
    ).map((utterance) => {
      const turn = known.get(utterance) ?? createTurn(utterance);
      known.set(utterance, turn);
      return turn;
    });
  });

  protected nothing({ session }: TranscriptsGetResult): string {
    if (this.store.find()) return "transcripts.noMatches";
    return session.active ? "meetings.waitingForSpeech" : "transcripts.noUtterances";
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.store.findInTranscript();
  }

  /** The field of Carbon does not submit a form. */
  protected submitByKey(event: Event): void {
    if (!(event instanceof KeyboardEvent) || isComposingKeyboardEvent(event)) return;
    if (!(event.composedPath()[0] instanceof HTMLInputElement)) return;
    event.preventDefault();
    this.store.findInTranscript();
  }
}

function createTurn(utterance: Utterance): Turn {
  const { sequence, text, speakerLabel, speakerId, startedAt, endedAt } = utterance;
  const at = startedAt ?? endedAt;
  return {
    sequence,
    text,
    speaker: speakerLabel ?? speakerId,
    at,
    time: timeOfDay(at),
    timeLabel: t("transcripts.sourceTime", { time: dateAndTime(at) }),
  };
}
