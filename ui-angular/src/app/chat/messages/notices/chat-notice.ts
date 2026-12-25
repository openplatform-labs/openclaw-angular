import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  readChatFallbackFailureText,
  readRetiredChatFailureTitle,
} from "@ui/pages/chat/components/chat-failure-text.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { ChatNoticeDetails } from "./chat-notice-details";
import { ChatRunFailureHeading } from "./chat-run-failure-heading";
import type { ChatNoticeRecovery, NoticeItem } from "./notice-types";

const failedReply = lazyComponent<unknown>(() =>
  import("./chat-failed-reply").then((module) => module.ChatFailedReply),
);

/**
 * A notice between the messages:
 *
 *     <app-chat-notice [item]="view.item" [modelCatalog]="view.modelCatalog"
 *       [presented]="view.presented" [recovery]="view.recovery"
 *       [onOpenHelper]="view.onOpenHelper" [onPermissionRetry]="view.onPermissionRetry" />
 *
 * For a failed run the title appears at once, and its actions as soon as their code is there.
 */
@Component({
  selector: "app-chat-notice",
  imports: [ChatImportBoundary, ChatNoticeDetails, ChatRunFailureHeading, NgTemplateOutlet],
  template: `
    @for (failure of failures(); track failure) {
      <ng-template #heading>
        @let title = headingTitle();
        @if (title === undefined) {
          <span class="chat-retired-failure" hidden></span>
        } @else {
          <div
            class="chat-group assistant chat-run-failure-row"
            [attr.data-chat-row-key]="item().key"
            [attr.data-ts]="item().timestamp"
          >
            <div class="chat-run-failure" role="status">
              <div class="chat-run-failure__body">
                <app-chat-run-failure-heading [title]="title" [repeatCount]="item().repeatCount" />
              </div>
            </div>
          </div>
        }
      </ng-template>
      @if (failedReply.failure()) {
        <ng-container [ngTemplateOutlet]="heading" />
      }
      @if (!failedReply.failure() || !retired()) {
        <app-chat-import-boundary
          inline
          [source]="failedReply"
          [inputs]="{ item: item(), recovery: recovery(), modelCatalog: modelCatalog() }"
          [fallback]="heading"
        />
      }
    } @empty {
      <app-chat-notice-details
        [item]="item()"
        [modelCatalog]="modelCatalog()"
        [presented]="presented()"
        [recovery]="recovery()"
        [onOpenHelper]="onOpenHelper()"
        [onPermissionRetry]="onPermissionRetry()"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatNotice {
  readonly item = input.required<NoticeItem>();
  readonly modelCatalog = input<ModelCatalogEntry[]>();
  readonly presented = input<boolean>();
  readonly recovery = input<ChatNoticeRecovery>();
  /** Functions of the pane. A notice without them has no button for it. */
  readonly onOpenHelper = input<(sessionKey: string) => void>();
  readonly onPermissionRetry = input<(message: string) => void>();

  protected readonly failedReply = failedReply;
  /** One entry for a failed run. Another run gets a view of its own. */
  protected readonly failures = computed(() => {
    const { runError, failure, fallbackRunError } = this.item();
    const key = runError?.runId || failure || Boolean(fallbackRunError);
    return key ? [key] : [];
  });

  readonly #retirement = computed(() => {
    const failure = this.item().runError;
    return failure && this.recovery()?.failureRetirement?.(failure.runId);
  });
  protected readonly retired = computed(() => this.#retirement() !== undefined);
  protected readonly headingTitle = computed(() => {
    const { fallbackRunError, failure: plain, runError, repeatCount, text } = this.item();
    if (fallbackRunError) {
      return fallbackRunError.failureCause
        ? t("chat.recovery.failedTitle")
        : readChatFallbackFailureText(fallbackRunError.summary).title;
    }
    if (plain) {
      return text;
    }
    const disposition = this.#retirement();
    return runError && disposition
      ? readRetiredChatFailureTitle(runError, repeatCount, disposition === "inline")
      : (runError?.presentation?.title ?? t("chat.recovery.failedTitle"));
  });
}
