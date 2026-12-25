import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { registerChatProviderReviewEnglish } from "@ui/i18n/locales/en-chat-provider-review.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ProviderReview } from "../session-features";

registerEnglishCatalog(registerChatProviderReviewEnglish);

/**
 * The provider paused or stopped the session: `providerReview` of the conversation notices. The
 * findings open in `ChatProviderReviewDialog`, which the pane shows.
 */
@Component({
  selector: "app-chat-provider-review-notice",
  imports: [Button, IconDirective, TranslatePipe],
  template: `
    @let view = owner().view();
    <span class="chat-composer-neighbor-card__icon" aria-hidden="true">
      <svg [appIcon]="warning"></svg>
    </span>
    <div class="chat-composer-neighbor-card__copy">
      <strong>{{ view.title }}</strong>
      <span>{{ view.body }}</span>
      @if (view.error && !view.open && !view.pending && !view.refreshing) {
        <span>{{ view.error }}</span>
      }
    </div>
    @if (view.hasFindings) {
      <button
        appButton
        type="button"
        kind="secondary"
        size="sm"
        [disabled]="!view.available"
        (click)="owner().open()"
      >
        {{ "chat.providerReview.review" | t }}
      </button>
    }
  `,
  host: {
    class: "chat-composer-neighbor-card chat-composer-neighbor-card--warn chat-provider-review",
    role: "alert",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatProviderReviewNotice {
  readonly owner = input.required<ProviderReview>();
  protected readonly warning = iconFor("alertTriangle");
}

/** What the provider found, and the message that continues the session. */
@Component({
  selector: "app-chat-provider-review-dialog",
  imports: [Button, DialogHeader, InlineAlert, ModalActions, ModalDialog, TranslatePipe],
  template: `
    @let view = owner().view();
    @if (view.open && view.review; as review) {
      <openclaw-modal-dialog
        [label]="'chat.providerReview.review' | t"
        (modalCancel)="owner().close()"
      >
        <section class="oc-dialog">
          <openclaw-dialog-header [title]="view.title" (closeRequest)="owner().close()" />
          <div class="oc-dialog__body content">
            @if (view.canContinue) {
              <h3>{{ "chat.providerReview.continuationTitle" | t }}</h3>
              <p>{{ "chat.providerReview.continuationBody" | t }}</p>
              <blockquote class="text">{{ review.continuationMessage }}</blockquote>
            } @else {
              <p>{{ "chat.providerReview.noContinuation" | t }}</p>
            }
            <h3>{{ "chat.providerReview.findings" | t }}</h3>
            <div class="text">{{ review.explanation }}</div>
            <p>
              {{
                (view.canContinue
                  ? "chat.providerReview.queueHelp"
                  : "chat.providerReview.queueStopped"
                ) | t
              }}
            </p>
            @if (view.error && !view.pending && !view.refreshing) {
              <app-inline-alert tone="danger" role="alert">{{ view.error }}</app-inline-alert>
            } @else if (view.submitted) {
              <p role="status">
                {{
                  (view.refreshing
                    ? "chat.providerReview.checkingStatus"
                    : "chat.providerReview.waiting"
                  ) | t
                }}
              </p>
            }
          </div>
          <openclaw-modal-actions class="oc-dialog__footer">
            <!-- Not "Continue": what the provider found has to be read first. -->
            <button
              data-modal-primary-focus
              appButton
              type="button"
              kind="secondary"
              (click)="owner().close()"
            >
              {{ "common.close" | t }}
            </button>
            @if (view.submitted) {
              <button
                appButton
                type="button"
                kind="secondary"
                [busy]="view.refreshing"
                (click)="owner().refresh()"
              >
                {{
                  (view.refreshing
                    ? "chat.providerReview.checkingStatus"
                    : "chat.providerReview.checkStatus"
                  ) | t
                }}
              </button>
            }
            <button
              appButton
              type="button"
              kind="secondary"
              [disabled]="!view.canWrite || view.pending"
              (click)="owner().reset()"
            >
              {{ "chat.providerReview.resetChat" | t }}
            </button>
            @if (view.canContinue) {
              <button
                appButton
                type="button"
                [disabled]="!view.canWrite || view.pending || view.submitted"
                (click)="owner().acknowledge()"
              >
                {{
                  (view.pending && !view.submitted
                    ? "chat.providerReview.continuing"
                    : "chat.providerReview.acknowledge"
                  ) | t
                }}
              </button>
            }
          </openclaw-modal-actions>
        </section>
      </openclaw-modal-dialog>
    }
  `,
  styles: `
    .content {
      display: grid;
      gap: 12px;
      max-height: 60dvh;
      overflow-y: auto;
    }

    h3,
    p {
      margin: 0;
    }

    h3 {
      font-size: 13px;
    }

    .text {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    blockquote {
      margin: 0;
      padding-inline-start: 16px;
      border-inline-start: 3px solid var(--border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatProviderReviewDialog {
  readonly owner = input.required<ProviderReview>();
}
