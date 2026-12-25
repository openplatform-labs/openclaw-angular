import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import type { Transcript } from "../engine/transcript";
import type { TranscriptProps } from "../engine/transcript-props";

const content = lazyComponent(() =>
  import("./chat-transcript-search-content").then((m) => m.TranscriptSearchContent),
);

/**
 * The search bar of a transcript, while its search is open. It stands above the conversation:
 *
 *     <app-transcript-search [transcript]="pane.transcript" [props]="frame.transcriptProps()" />
 *
 * `getTranscriptState(paneId).search` opens and closes it.
 *
 * Port of ui/src/pages/chat/components/chat-transcript-search.tsx.
 */
@Component({
  selector: "app-transcript-search",
  imports: [ChatImportBoundary],
  template: `
    @if (open()) {
      <app-chat-import-boundary
        inline
        [source]="content"
        [inputs]="{ transcript: transcript(), props: props() }"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptSearch {
  readonly transcript = input.required<Transcript>();
  readonly props =
    input.required<Pick<TranscriptProps, "paneId" | "historyPagination" | "transcriptVisible">>();

  protected readonly content = content;
  private readonly paneId = computed(() => this.props().paneId);
  protected readonly open = subscribableSignal(
    () => getTranscriptState(this.paneId()).search,
    (search) => search.snapshot.open,
  );
}
