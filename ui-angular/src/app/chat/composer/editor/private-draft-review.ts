import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { downloadBlobFile } from "@ui/lib/download.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { getChatAttachmentBlob } from "@ui/pages/chat/attachment-payload-store.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { PrivateDraftReview } from "../../../pages/chat/platform/private-composer-recovery-dialog";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextarea } from "../../../shared/carbon/elements/textarea";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * Asks what happens to a private draft before the page reloads. The draft exists only in this
 * tab, so its text can be copied and its attachments saved first. Port of
 * ui/src/pages/chat/components/private-composer-recovery-content.tsx.
 */
@Component({
  selector: "openclaw-private-draft-review",
  imports: [CdsButton, CdsTextarea, DialogHeader, ModalActions, ModalDialog, TranslatePipe],
  template: `
    @let draft = review().draft;
    <openclaw-modal-dialog
      [label]="title()"
      [description]="description()"
      (modalCancel)="review().finish(false)"
    >
      <div class="oc-dialog">
        <openclaw-dialog-header
          [title]="title()"
          [description]="description()"
          (closeRequest)="review().finish(false)"
        />
        <div class="oc-dialog__body private-draft-review">
          @if (draft.text) {
            <cds-textarea
              readonly
              [rows]="6"
              [label]="draft.labels?.text ?? ('chat.privateDraftReload.text' | t)"
              [value]="draft.text"
            ></cds-textarea>
            <cds-button kind="tertiary" size="md" (click)="copyText()">{{
              (copied() ? "common.copied" : "chat.privateDraftReload.copy") | t
            }}</cds-button>
          }
          @if (draft.hasGoal) {
            <p>{{ "chat.privateDraftReload.goal" | t }}</p>
          }
          @if (draft.pendingReads > 0) {
            <p>{{ "chat.privateDraftReload.reading" | t }}</p>
          }
          @for (attachment of draft.attachments; track attachment.id) {
            <cds-button kind="tertiary" size="md" (click)="download(attachment)">{{
              "chat.privateDraftReload.download" | t: { name: nameOf(attachment) }
            }}</cds-button>
          }
          <p class="private-draft-review__error" role="alert">
            {{ error() ? ("chat.privateDraftReload." + error() | t) : "" }}
          </p>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <cds-button
            data-modal-primary-focus
            kind="secondary"
            size="md"
            (click)="review().finish(false)"
            >{{ "chat.privateDraftReload.keep" | t }}</cds-button
          >
          <cds-button kind="danger" size="md" (click)="review().finish(current())">{{
            draft.labels?.discard ?? ("chat.privateDraftReload.discard" | t)
          }}</cds-button>
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  styles: `
    .oc-dialog__body.private-draft-review {
      justify-items: start;
      overflow-wrap: anywhere;
    }

    .private-draft-review > cds-textarea {
      justify-self: stretch;
    }

    .private-draft-review > p {
      margin: 0;
    }

    /* Two lines are reserved, so that an error moves nothing. */
    .private-draft-review > .private-draft-review__error {
      min-height: 3em;
      color: var(--danger);
    }
  `,
  // The body belongs to the content that the modal dialog projects.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivateDraftReviewDialog {
  readonly review = input.required<PrivateDraftReview>();

  protected readonly copied = signal(false);
  protected readonly error = signal<"copyFailed" | "attachmentUnavailable" | null>(null);
  protected readonly title = computed(
    () => this.review().draft.labels?.title ?? t("chat.privateDraftReload.title"),
  );
  protected readonly description = computed(
    () => this.review().draft.labels?.description ?? t("chat.privateDraftReload.description"),
  );

  /** The draft that is shown is still the one in the composer. */
  protected current(): boolean {
    const { signal: request, isCurrent } = this.review().draft;
    return !request.aborted && isCurrent();
  }

  protected nameOf({ fileName, mimeType }: ChatAttachment): string {
    return fileName ?? mimeType;
  }

  protected async copyText(): Promise<void> {
    if (!this.current()) {
      this.review().finish(false);
      return;
    }
    const copied = await copyToClipboard(this.review().draft.text, () => this.current());
    if (this.current()) {
      this.copied.set(copied);
      this.error.set(copied ? null : "copyFailed");
    }
  }

  protected download(attachment: ChatAttachment): void {
    if (!this.current()) {
      this.review().finish(false);
      return;
    }
    const blob = getChatAttachmentBlob(attachment);
    if (blob) {
      downloadBlobFile(attachment.fileName ?? "attachment", blob);
    } else {
      this.error.set("attachmentUnavailable");
    }
  }
}
