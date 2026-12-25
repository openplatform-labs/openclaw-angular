import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type {
  FileDraft,
  FileDraftReview,
} from "../../../pages/chat/live-events/substitutes/file-draft-recovery-dialog";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextarea } from "../../../shared/carbon/elements/textarea";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";

registerEnglishCatalog(registerFilePreviewEnglish);

/**
 * Asks what happens to edited files before the page reloads. Port of
 * ui/src/pages/chat/components/file-draft-recovery-dialog-view.tsx.
 */
@Component({
  selector: "openclaw-file-draft-review",
  imports: [CdsButton, CdsTextarea, DialogHeader, ModalActions, ModalDialog, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      [label]="'chat.detailPanel.draftRecovery.review' | t"
      [description]="'chat.detailPanel.draftRecovery.description' | t"
      (modalCancel)="review().finish()"
    >
      <div class="oc-dialog">
        <openclaw-dialog-header
          [title]="'chat.detailPanel.draftRecovery.review' | t"
          [description]="'chat.detailPanel.draftRecovery.description' | t"
          (closeRequest)="review().finish()"
        />
        <div class="oc-dialog__body file-draft-review">
          @for (draft of review().remaining(); track draft) {
            <section #group role="group" [attr.aria-label]="nameOf(draft)">
              @if (draft.context; as context) {
                <div class="file-draft-review__session">
                  <strong>{{ context.sessionTitle }}</strong>
                  <span>{{ context.paneLabel }}</span>
                  <span>{{ context.sessionKey }}</span>
                </div>
              }
              <cds-textarea
                readonly
                [rows]="6"
                [label]="draft.path"
                [value]="draft.content"
              ></cds-textarea>
              <div class="file-draft-review__actions">
                <cds-button kind="tertiary" size="md" (click)="review().copy(draft)">{{
                  review().copied() === draft
                    ? ("common.copied" | t)
                    : ("chat.detailPanel.draftRecovery.copy" | t: { name: draft.name })
                }}</cds-button>
                <cds-button kind="tertiary" size="md" (click)="review().download(draft)">{{
                  "chat.detailPanel.draftRecovery.download" | t: { name: draft.name }
                }}</cds-button>
                <cds-button kind="danger" size="md" (click)="discard(draft, group)">{{
                  "chat.detailPanel.draftRecovery.discard" | t: { name: draft.name }
                }}</cds-button>
              </div>
            </section>
          }
          <p class="file-draft-review__error" role="alert">{{ review().error() }}</p>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <cds-button
            data-modal-primary-focus
            kind="secondary"
            size="md"
            (click)="review().finish()"
            >{{ "chat.detailPanel.draftRecovery.keep" | t }}</cds-button
          >
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  styles: `
    .oc-dialog__body.file-draft-review {
      gap: 24px;
      overflow-wrap: anywhere;
    }

    .file-draft-review > section {
      display: grid;
      gap: 12px;
      min-width: 0;
    }

    .file-draft-review__session {
      display: grid;
      gap: 2px;
      color: var(--muted);

      & > strong {
        color: var(--text-strong);
      }
    }

    .file-draft-review__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .file-draft-review > .file-draft-review__error {
      min-height: 3em;
      margin: 0;
      color: var(--danger);
    }
  `,
  // The body belongs to the content that the modal dialog projects.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileDraftReviewDialog {
  readonly review = input.required<FileDraftReview>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected nameOf({ path, context }: FileDraft): string {
    return [path, context?.sessionTitle, context?.paneLabel, context?.sessionKey]
      .filter(Boolean)
      .join(" — ");
  }

  /** The focus of a discarded draft goes to the button that keeps the others. */
  protected discard(draft: FileDraft, group: HTMLElement): void {
    const hadFocus = group.contains(document.activeElement);
    const review = this.review();
    const count = review.remaining().length;
    review.discard(draft);
    if (hadFocus && count > 1 && review.remaining().length < count) {
      this.element.querySelector<HTMLElement>("[data-modal-primary-focus]")?.focus();
    }
  }
}
