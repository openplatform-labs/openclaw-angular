import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  type TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import { AttachmentPreviewChip } from "../../media/attachments/attachment-preview-chip";
import { AttachmentRemove } from "../../media/attachments/attachment-remove";
import { CompactAttachmentFile } from "../../media/attachments/compact-attachment-file";
import type { AttachmentPreviewModel, AttachmentTile, ImagePreview } from "./attachment-preview";
import { ComposerPastedText } from "./composer-pasted-text";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

/** What the view of the comments in a draft gets. */
export type DraftCommentsContext = {
  readonly $implicit: {
    /** Each has a `selectionAnnotation`. */
    readonly comments: readonly ChatAttachment[];
    readonly editable: boolean;
    readonly disabled: boolean;
  };
};

/** A picture of a draft, which opens in the lightbox where there is one. */
@Component({
  selector: "app-attachment-image",
  template: `
    @if (image().open; as open) {
      <button
        #button
        type="button"
        class="chat-message-image-button chat-attachment-image-button"
        [attr.aria-label]="open.label"
        (click)="open.run()"
      >
        <img [src]="image().src" [alt]="image().alt" />
      </button>
    } @else {
      <img [src]="image().src" [alt]="image().alt" />
    }
  `,
  host: { "[style.display]": '"contents"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AttachmentImage {
  readonly image = input.required<ImagePreview>();
  readonly button = viewChild<ElementRef<HTMLButtonElement>>("button");
}

/** A picture of a page with marked regions. The browser panel can move the focus to it. */
@Component({
  selector: "app-browser-annotation-preview",
  imports: [AttachmentImage, AttachmentRemove],
  template: `
    <div class="chat-browser-annotation-card__preview">
      @if (tile().image; as image) {
        <app-attachment-image [image]="image" />
      }
    </div>
    <div class="chat-attachment-file__body chat-browser-annotation-card__body">
      <span
        class="chat-attachment-file__name chat-browser-annotation-card__identity"
        [title]="tile().name"
        >{{ tile().name }}</span
      >
      <span class="chat-attachment-file__meta chat-browser-annotation-card__meta">
        <span>{{ tile().regions }}</span>
      </span>
    </div>
    <app-attachment-remove
      [label]="tile().removeLabel"
      [disabled]="tile().disabled"
      (click)="tile().remove()"
    />
  `,
  host: {
    class: "chat-attachment-thumb chat-attachment-thumb--browser-annotation",
    role: "group",
    "[attr.aria-label]": "tile().groupLabel",
    "[attr.data-attachment-id]": "tile().id",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class BrowserAnnotationPreview {
  readonly tile = input.required<Extract<AttachmentTile, { kind: "annotation" }>>();
  private readonly image = viewChild(AttachmentImage);
  private readonly removeButton = viewChild.required(AttachmentRemove);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const button = this.image()?.button() ?? this.removeButton().button();
      const release = untracked(this.tile).registerFocus(button.nativeElement);
      if (release) {
        destroyRef.onDestroy(release);
      }
    });
  }
}

/**
 * The files of a draft in one row above the message field, which scrolls sideways.
 *
 * Port of ui/src/pages/chat/components/chat-attachment-preview-strip.tsx. AttachmentPreview loads it
 * with the first file.
 */
@Component({
  selector: "app-attachment-preview-strip",
  imports: [
    AttachmentImage,
    AttachmentPreviewChip,
    AttachmentRemove,
    BrowserAnnotationPreview,
    CompactAttachmentFile,
    ComposerPastedText,
    NgTemplateOutlet,
    ScrollStateDirective,
    TranslatePipe,
  ],
  templateUrl: "./attachment-preview-strip.html",
  host: { "[style.display]": '"contents"' },
  styleUrls: [
    "../../media/attachments/styles/attachment-file.css",
    "./styles/attachment-strip.css",
    "./styles/attachment-tiles.css",
    "./styles/attachment-loading.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentPreviewStrip {
  readonly preview = input.required<AttachmentPreviewModel>();
  /** Draws the comments of the draft. Without it they are a chip that only counts and removes. */
  readonly comments = input<TemplateRef<DraftCommentsContext>>();

  protected readonly icons = iconData;
}
