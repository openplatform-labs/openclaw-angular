import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { CommentPreview } from "@ui/pages/chat/components/chat-comment-preview.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip, type TooltipOptions } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import type { ObserveElement } from "../../media/attachments/attachment-admission";
import { AttachmentPreviewChip } from "../../media/attachments/attachment-preview-chip";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

export type { CommentPreview };

/**
 * One comment in the list of a CommentPreviewChip: the quoted text on one line and what the user
 * says about it. Buttons for it are its content.
 *
 *     <ol class="chat-comment-preview__list" role="list">
 *       <li appCommentPreviewRow [comment]="comment"></li>
 *     </ol>
 */
@Component({
  selector: "li[appCommentPreviewRow]",
  imports: [ScrollStateDirective, TranslatePipe],
  template: `
    <div class="chat-comment-preview__body">
      <span class="muted">{{ "chat.messages.annotationSelectedText" | t }}</span>
      <div class="chat-comment-preview__text chat-comment-preview__text--selection">
        <ng-container>{{ comment().text }}</ng-container>
      </div>
      @if (comment().comment; as text) {
        <span class="muted">{{ "chat.messages.annotationUserComment" | t }}</span>
        <div
          class="chat-comment-preview__text chat-comment-preview__text--comment"
          tabindex="0"
          role="region"
          appScrollState
          [attr.aria-label]="'chat.messages.annotationUserComment' | t"
        >
          <ng-container>{{ text }}</ng-container>
        </div>
      }
    </div>
    <ng-content />
  `,
  host: { class: "chat-comment-preview__item" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommentPreviewRow {
  readonly comment = input.required<CommentPreview>();
}

export type CommentPreviewRemoval = {
  readonly disabled: boolean;
  onRemove(event: Event): void;
};

/**
 * "2 comments": a chip that shows its content, a list of CommentPreviewRow, in a card on hover, on
 * focus and on a press. With `removal` it belongs to a draft and has a cross.
 *
 *     <app-comment-preview-chip [count]="2" (reveal)="load()"><ol …>…</ol></app-comment-preview-chip>
 *
 * Port of ui/src/pages/chat/components/chat-comment-preview.tsx.
 */
@Component({
  selector: "app-comment-preview-chip",
  imports: [AttachmentPreviewChip, ScrollStateDirective, Tooltip, TranslatePipe],
  template: `
    <app-attachment-preview-chip
      [icon]="icon"
      [elementRef]="elementRef()"
      [removal]="chipRemoval()"
      [appTooltip]="preview"
      [appTooltipOptions]="tooltipOptions()"
      (reveal)="reveal.emit()"
      (chipClick)="reveal.emit()"
    >
      @for (part of label(); track $index) {
        @if (part.trim()) {
          <ng-container>{{ part }}</ng-container>
        } @else {
          <span class="chat-comment-count-gap">{{ part }}</span>
        }
      }
    </app-attachment-preview-chip>
    <ng-template #preview>
      <div
        class="chat-comment-preview__scroll"
        tabindex="0"
        role="region"
        appScrollState
        [attr.aria-label]="'chat.messages.annotations' | t"
      >
        <ng-content />
      </div>
    </ng-template>
  `,
  host: {
    style: "display: contents",
    class: "chat-comment-preview",
    "[class.chat-comment-preview--editable]": "removal() !== undefined",
  },
  styleUrls: ["./styles/comment-preview.css", "./styles/comment-preview-editable.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommentPreviewChip {
  readonly count = input.required<number>();
  readonly removal = input<CommentPreviewRemoval>();
  /** Gets the chip, to notice when it comes near the viewport. */
  readonly elementRef = input<ObserveElement>();
  /** The pointer or the focus came to the chip, or it was pressed. */
  readonly reveal = output();

  protected readonly icon = iconFor("messageSquare");
  private readonly chip = viewChild.required(AttachmentPreviewChip);
  private readonly tooltip = viewChild.required(Tooltip);

  protected readonly label = computed(() => {
    const count = this.count();
    const key = count === 1 ? "chat.messages.annotationCount" : "chat.messages.annotationsCount";
    return t(key, { count: String(count) }).split(/(\s+)/u);
  });
  protected readonly chipRemoval = computed(() => {
    const removal = this.removal();
    return removal && { ...removal, label: t("chat.messages.removeAnnotations") };
  });
  protected readonly tooltipOptions = computed((): TooltipOptions => {
    const editable = this.removal() !== undefined;
    return {
      placement: "top",
      describe: false,
      openOnClick: true,
      class: `chat-comment-preview${editable ? " chat-comment-preview--editable" : ""}`,
      ...(editable && {
        descriptionTarget: () => this.trigger() ?? null,
        hoverDismissDelay: 200,
      }),
    };
  });

  /** The button inside the chip of a draft. */
  trigger(): HTMLButtonElement | undefined {
    return this.chip().trigger()?.nativeElement;
  }

  isOpen(): boolean {
    return this.tooltip().isOpen();
  }
}
