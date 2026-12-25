import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { CommentPreviewChip, CommentPreviewRow } from "./chat-comment-preview";
import { dispatchChatCommentAction, isCommentAttachment } from "./comment-actions";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

/**
 * The comments of a draft as one chip, with buttons to edit and remove each. What the buttons do is
 * up to whoever listens to `openclaw-comment-action` around it: ChatCommentController in a chat.
 *
 *     <app-chat-selection-annotations
 *       [attachments]="draft.comments" [commentsEditable]="draft.editable" [disabled]="draft.disabled" />
 *
 * Port of ui/src/pages/chat/components/chat-selection-annotations.tsx and
 * chat-selection-annotation-rows.tsx.
 */
@Component({
  selector: "app-chat-selection-annotations",
  imports: [CommentPreviewChip, CommentPreviewRow, IconButton, TranslatePipe],
  template: `
    @if (comments().length > 0) {
      <app-comment-preview-chip [count]="comments().length" [removal]="removal()">
        <ol class="chat-comment-preview__list" role="list">
          @for (comment of comments(); track comment.id; let index = $index) {
            <li appCommentPreviewRow [comment]="comment.selectionAnnotation">
              <span class="chat-comment-preview__actions">
                @if (commentsEditable()) {
                  <button
                    appIconButton
                    type="button"
                    [icon]="icons.edit"
                    [label]="'chat.messages.editAnnotation' | t: { number: '' + (index + 1) }"
                    [tooltip]="false"
                    [disabled]="disabled()"
                    (click)="edit($event, comment.id)"
                  ></button>
                }
                <button
                  #remove
                  appIconButton
                  type="button"
                  [icon]="icons.remove"
                  [label]="'chat.messages.deleteAnnotation' | t"
                  [tooltip]="false"
                  [attr.data-comment-delete]="comment.id"
                  [disabled]="disabled()"
                  (click)="delete($event, comment.id)"
                ></button>
              </span>
            </li>
          }
        </ol>
      </app-comment-preview-chip>
    }
  `,
  host: { style: "display: contents" },
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSelectionAnnotations {
  /** Those without a `selectionAnnotation` are left out. */
  readonly attachments = input<readonly ChatAttachment[]>([]);
  readonly commentsEditable = input(true);
  readonly disabled = input(false);

  protected readonly icons = { edit: iconFor("pencil"), remove: iconFor("trash") };
  protected readonly comments = computed(() => this.attachments().filter(isCommentAttachment));
  protected readonly removal = computed(() => ({
    disabled: this.disabled(),
    onRemove: (event: Event) => dispatchChatCommentAction(event, undefined, "delete-all"),
  }));

  private readonly chip = viewChild(CommentPreviewChip);
  private readonly removeButtons = viewChildren<unknown, ElementRef<HTMLButtonElement>>("remove", {
    read: ElementRef,
  });

  protected edit(event: Event, id: string): void {
    // The card closes as soon as the editor takes the focus, so that the editor points to the chip.
    const anchor = this.chip()?.trigger();
    dispatchChatCommentAction(event, id, "edit", anchor && { anchor });
  }

  protected delete(event: Event, id: string): void {
    dispatchChatCommentAction(event, id, "delete", { focusDelete: this.focusDelete });
  }

  private readonly focusDelete = (id: string): void => {
    if (this.chip()?.isOpen()) {
      this.removeButtons()
        .find((button) => button.nativeElement.dataset["commentDelete"] === id)
        ?.nativeElement.focus({ preventScroll: true });
    }
  };
}
