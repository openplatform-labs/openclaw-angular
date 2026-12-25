import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { RunFailureNotice } from "@openclaw-src/shared/run-failure-notice.js";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { loadFailedReply } from "../../../pages/chat/platform/chat-failed-reply-loader";
import { ChatRunFailureNotice, type ChatRunFailureAction } from "./chat-run-failure-notice";
import { FallbackRunFailure } from "./fallback-run-failure";
import type { ChatNoticeRecovery, NoticeItem } from "./notice-types";
import { RunFailure } from "./run-failure";

const NO_ACTIONS: readonly ChatRunFailureAction[] = [];

/** What stands in place of an answer that failed. ChatNotice loads it when it is needed. */
@Component({
  selector: "app-chat-failed-reply",
  imports: [ChatRunFailureNotice, FallbackRunFailure, RunFailure],
  template: `
    @if (notice(); as failure) {
      <app-run-failure
        [item]="item()"
        [failure]="failure"
        [recovery]="recovery()"
        [modelCatalog]="modelCatalog()"
      />
    } @else if (item().fallbackRunError; as error) {
      <app-fallback-run-failure [item]="item()" [error]="error" [recovery]="recovery()" />
    } @else {
      <div
        class="chat-group chat-run-failure-row"
        [attr.data-chat-row-key]="item().key"
        [attr.data-ts]="item().timestamp"
      >
        <openclaw-chat-run-failure-notice
          [title]="item().text"
          [description]="item().description"
          [files]="item().files"
          [actions]="noActions"
        />
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatFailedReply {
  readonly item = input.required<NoticeItem>();
  readonly recovery = input<ChatNoticeRecovery>();
  readonly modelCatalog = input<ModelCatalogEntry[]>();

  protected readonly noActions = NO_ACTIONS;
  protected readonly notice = computed((): RunFailureNotice | undefined => {
    const { runError, fallbackRunError: error } = this.item();
    return (
      runError ??
      (error?.runId && error.failureCause
        ? { runId: error.runId, summary: error.summary, cause: error.failureCause }
        : undefined)
    );
  });

  constructor() {
    // Without these actions the failure is still shown, so a failed import only costs the buttons
    // that need them. The pane asks again with the next failed reply.
    loadFailedReply().catch((error: unknown) => {
      console.warn("[openclaw] the actions of a failed reply could not be loaded", error);
    });
  }
}
