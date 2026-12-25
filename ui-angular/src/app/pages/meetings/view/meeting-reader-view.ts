import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import arrowLeft from "@carbon/icons/es/arrow--left/16.js";
import downloadIcon from "@carbon/icons/es/download/16.js";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { type HubTab, HubTabs } from "../../../shared/settings-kit/hub-tabs";
import { Button } from "../../../shared/ui/button";
import type { ReaderTab } from "../state/meeting-selection";
import { MeetingsStore } from "../state/meetings.store";
import { LiveTag } from "./live-tag";
import { MeetingSummary } from "./meeting-summary";
import { MeetingTranscript } from "./meeting-transcript";
import { MeetingsLoading } from "./meetings-loading";
import { MeetingsReadError } from "./read-error";
import { dateAndTime } from "./source-times";

/** The meeting that is open. What was read stays while a later read fails. */
@Component({
  selector: "app-meeting-reader",
  imports: [
    Button,
    HubTabs,
    IconDirective,
    LiveTag,
    MeetingsLoading,
    MeetingsReadError,
    MeetingSummary,
    MeetingTranscript,
    TranslatePipe,
  ],
  templateUrl: "./meeting-reader-view.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingReaderView {
  protected readonly store = inject(MeetingsStore);
  protected readonly reader = this.store.reader;
  protected readonly arrowLeft = arrowLeft;
  protected readonly downloadIcon = downloadIcon;
  protected readonly formats = ["markdown", "jsonl"] as const;
  protected readonly dateAndTime = dateAndTime;

  protected readonly tabs = computed((): HubTab<ReaderTab>[] => [
    { value: "summary", label: t("transcripts.summary") },
    { value: "text", label: t("transcripts.text") },
  ]);
  protected readonly loading = computed(() => {
    const shown = this.store.tab() === "summary" ? this.reader.summary() : this.reader.lastPage();
    return this.store.readerPending() && !shown && !this.store.readerError();
  });
  protected readonly session = computed(() => this.reader.page()?.session);
  protected readonly elapsed = computed(() => {
    const startedAt = Date.parse(this.session()?.startedAt ?? "");
    return formatDurationCompact(Math.max(0, this.store.now() - startedAt));
  });
  protected readonly source = computed(() => {
    const source = this.session()?.source;
    return [
      source?.providerId,
      source?.accountId,
      source?.guildId,
      source?.channelId,
      source?.meetingUrl,
      source?.threadTs,
      source?.fileId,
    ]
      .filter(Boolean)
      .join(" · ");
  });

  protected close(event: MouseEvent): void {
    handleNavigationClick(event, () => this.store.closeMeeting());
  }
}
