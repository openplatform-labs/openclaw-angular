import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { attachmentContextCopyRef } from "@ui/pages/chat/components/chat-attachment-context-copy.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { AttachmentCardHeader } from "./attachment-card-header";
import { AttachmentCardInputs } from "./attachment-card-inputs";
import { AttachmentPreviewSkeleton } from "./attachment-preview-skeleton";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * A file in the side panel that has no reader of its own, still waits for its address, or failed.
 * It keeps the size of the preview. Content goes below.
 *
 * Port of AttachmentStateCard in ui/src/pages/chat/components/chat-attachment-card-solid.tsx.
 */
@Component({
  selector: "app-attachment-state-card",
  imports: [AttachmentCardHeader, AttachmentPreviewSkeleton, Button, TranslatePipe],
  template: `
    <app-attachment-card-header
      visualMode="preview-with-favicon"
      [kind]="kind()"
      [label]="label()"
      [mimeType]="mimeType()"
      [sizeBytes]="sizeBytes()"
      [durationMs]="durationMs()"
      [downloadHref]="downloadHref()"
      [downloadPending]="downloadPending()"
      [downloadPendingFocusable]="downloadPendingFocusable()"
      [loading]="loading()"
      [expandLabel]="expandLabel()"
      [voiceNote]="voiceNote()"
      [onPlay]="onPlay()"
      [onDownload]="onDownload()"
      [onExpand]="onExpand()"
    />
    <div class="sidebar-attachment-preview__state" [style.--preview-ratio]="previewRatio()">
      @if (downloadPending() || imagePreview()) {
        <app-attachment-preview-skeleton />
      }
      @if (imagePreview()) {
        @for (src of downloadHref() ? [downloadHref()] : []; track src) {
          <img
            #image
            class="sidebar-attachment-preview__image"
            [src]="src"
            [alt]="label()"
            (load)="image.dataset['preview'] = 'ready'"
            (error)="image.dataset['preview'] = 'error'"
          />
        }
      }
      @if (!downloadPending()) {
        <div class="sidebar-attachment-preview__unavailable">
          {{ "chat.attachments.previewUnavailable" | t }}
          @if (error(); as error) {
            <span>{{ error }}</span>
          }
          @if (onRetry(); as retry) {
            <button appButton type="button" kind="tertiary" (click)="retry()">
              {{ "common.retry" | t }}
            </button>
          }
        </div>
      }
    </div>
    <ng-content />
  `,
  host: {
    "[class]": '"chat-assistant-attachment-card--" + kind()',
    class: "chat-assistant-attachment-card sidebar-attachment-preview__state-card",
    "[attr.aria-busy]": 'downloadPending() ? "true" : null',
  },
  styleUrls: ["./styles/attachment-card.css", "./styles/attachment-state-card.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentStateCard extends AttachmentCardInputs {
  /** Shows `downloadHref` as a picture. */
  readonly imagePreview = input.required<boolean>();
  /** Such as "16 / 9". */
  readonly previewRatio = input<string>();
  readonly error = input<string>();
  readonly onRetry = input<() => void>();

  constructor() {
    super();
    attachmentContextCopyRef(() => ({
      name: this.label(),
      href: this.onDownload() || this.downloadPending() ? undefined : this.downloadHref(),
    }))(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }
}
