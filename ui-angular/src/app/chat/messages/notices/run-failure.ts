import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { RunFailureNotice } from "@openclaw-src/shared/run-failure-notice.js";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { ChatRunFailureNotice } from "./chat-run-failure-notice";
import type { ChatNoticeRecovery, NoticeItem } from "./notice-types";
import { createRunFailure } from "./run-failure-model";

/** A run that failed, with its cause and its ways to go on. */
@Component({
  selector: "app-run-failure",
  imports: [ChatRunFailureNotice],
  template: `
    @let title = model.title();
    @if (title === undefined) {
      <span class="chat-retired-failure" hidden></span>
    } @else {
      <div
        class="chat-group assistant chat-run-failure-row"
        [attr.data-chat-row-key]="item().key"
        [attr.data-ts]="item().timestamp"
        [attr.data-run-failure]="failure().runId"
      >
        <openclaw-chat-run-failure-notice
          [title]="title"
          [card]="model.card()"
          [description]="model.description()"
          [details]="model.details()"
          [repeatCount]="item().repeatCount"
          [actions]="model.actions()"
          [waiting]="model.waiting()"
          [usageDetails]="model.usageDetails()"
          [feedback]="model.feedback()"
          [onFocusComposer]="recovery()?.onFocusComposer"
        />
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunFailure {
  readonly item = input.required<NoticeItem>();
  readonly failure = input.required<RunFailureNotice>();
  readonly recovery = input<ChatNoticeRecovery>();
  readonly modelCatalog = input<ModelCatalogEntry[]>();

  protected readonly model = createRunFailure({
    failure: this.failure,
    repeatCount: () => this.item().repeatCount,
    recovery: this.recovery,
    modelCatalog: this.modelCatalog,
  });
}
