import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { formatTimeMs } from "@ui/lib/format.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { ModelChangeLabel } from "./model-change-label";
import { NoticeBody } from "./notice-body";
import { isHandoff, noticeChange } from "./notice-model";
import type { ChatNoticeRecovery, NoticeItem } from "./notice-types";
import { ChatSystemLine } from "./system-line";

/** A notice as a line with its text below, and what the person can do about it. */
@Component({
  selector: "app-ordinary-notice",
  imports: [Button, ChatSystemLine, ModelChangeLabel, NoticeBody, TranslatePipe],
  template: `
    @let notice = item();
    <div
      class="chat-notice"
      [class.chat-notice--model-change]="notice.modelChange || notice.sentenceCase"
      [class.chat-notice--danger]="notice.tone === 'danger'"
      [attr.data-chat-row-key]="notice.key"
      [attr.data-ts]="notice.timestamp"
      [attr.role]="notice.tone === 'danger' ? 'alert' : null"
    >
      @if (notice.label) {
        <app-chat-system-line
          [icon]="icon()"
          [label]="change()?.label ?? notice.label"
          [metric]="metric()"
          [detail]="notice.handoffDetail"
        >
          @if (change(); as change) {
            <app-model-change-label [change]="change" />
          } @else {
            {{ notice.label }}
          }
        </app-chat-system-line>
      }
      @if (notice.description) {
        <div class="chat-divider__details">
          <span class="chat-divider__description">{{ notice.description }}</span>
        </div>
      }
      @if (notice.text) {
        <app-notice-body [text]="notice.text" />
      }
      @if (notice.helperSessionKey; as helper) {
        @if (onOpenHelper(); as open) {
          <div class="chat-notice__actions">
            <button appButton type="button" kind="tertiary" (click)="open(helper)">
              {{ "chat.systemNotice.viewTaskUpdate" | t }}
            </button>
          </div>
        }
      }
      @if (notice.retiredPendingInput; as retired) {
        @if (dismiss(); as dismiss) {
          <div class="chat-notice__actions">
            <button
              appButton
              type="button"
              kind="tertiary"
              [attr.aria-label]="
                'chat.pendingInputs.dismissCancelled' | t: { preview: retired.preview }
              "
              (click)="dismiss(retired.id)"
            >
              {{ "chat.pendingInputs.dismiss" | t }}
            </button>
          </div>
        }
      }
    </div>
  `,
  styleUrl: "./styles/notice.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrdinaryNotice {
  readonly item = input.required<NoticeItem>();
  readonly modelCatalog = input<ModelCatalogEntry[]>();
  readonly recovery = input<ChatNoticeRecovery>();
  /** A function, because without it the notice has no button. */
  readonly onOpenHelper = input<(sessionKey: string) => void>();

  protected readonly change = computed(() => noticeChange(this.item(), this.modelCatalog()));
  protected readonly icon = computed(() => {
    const item = this.item();
    return item.modelChange && !isHandoff(item) ? undefined : item.icon;
  });
  protected readonly metric = computed(() => {
    i18nRevision();
    const item = this.item();
    return (
      [item.handoffMetric, item.showTimestamp ? formatTimeMs(item.timestamp) : undefined]
        .filter(Boolean)
        .join(" · ") || undefined
    );
  });
  protected readonly dismiss = computed(() => this.recovery()?.onDismissPendingInput);
}
