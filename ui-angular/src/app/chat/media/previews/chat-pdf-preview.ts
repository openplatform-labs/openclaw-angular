import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { DomSanitizer, type SafeResourceUrl } from "@angular/platform-browser";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { FilePreviewSource } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { AttachmentPreviewSkeleton } from "../attachments/attachment-preview-skeleton";
import { CompactAttachmentCard } from "../attachments/compact-attachment-card";
import { FileDownloadButton } from "./file-download-button";
import { createPdfPreview } from "./pdf-preview";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * Shows a PDF file in the reader of the browser.
 *
 * Port of ui/src/pages/chat/components/chat-pdf-preview.tsx.
 */
@Component({
  selector: "openclaw-chat-pdf-preview",
  imports: [AttachmentPreviewSkeleton, CompactAttachmentCard, FileDownloadButton, TranslatePipe],
  template: `
    <div class="sidebar-pdf-preview" [attr.aria-label]="label()">
      <div class="sidebar-pdf-preview__surface">
        @switch (view().status) {
          @case ("ready") {
            <iframe
              class="sidebar-pdf-preview__frame"
              [title]="label()"
              referrerpolicy="no-referrer"
              [src]="address()"
            ></iframe>
          }
          @case ("unavailable") {
            <div class="sidebar-attachment-preview__unavailable" role="alert">
              {{ "chat.attachments.previewUnavailable" | t }}
              @if (file(); as file) {
                <app-file-download-button
                  showLabel
                  [scopeKey]="sourceIdentity()"
                  [download]="file.download"
                />
              } @else {
                <app-compact-attachment-card
                  kind="document"
                  [label]="label()"
                  [mimeType]="mimeType()"
                  [sizeBytes]="sizeBytes()"
                  [downloadHref]="downloadHref()"
                />
              }
            </div>
          }
          @default {
            <app-attachment-preview-skeleton />
          }
        }
      </div>
    </div>
  `,
  styleUrls: ["./styles/attachment-preview.css", "./styles/pdf-preview.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPdfPreview {
  readonly src = input.required<string>();
  /** Names the file apart from its ticket, so that a renewed `src` keeps the open reader. */
  readonly sourceIdentity = input.required<string>();
  readonly label = input.required<string>();
  readonly mimeType = input("");
  readonly sizeBytes = input<number>();
  /** Requests the file instead of reading `src`. */
  readonly file = input<FilePreviewSource>();

  private readonly sanitizer = inject(DomSanitizer);
  protected readonly view = createPdfPreview(() => ({
    src: this.src(),
    sourceIdentity: this.sourceIdentity(),
    sizeBytes: this.sizeBytes(),
    file: this.file(),
  }));
  /** Only an address that the worker of this page made from the bytes, never one of the file. */
  protected readonly address = computed((): SafeResourceUrl | null => {
    const view = this.view();
    return view.status === "ready" && view.url.startsWith("blob:")
      ? this.sanitizer.bypassSecurityTrustResourceUrl(view.url)
      : null;
  });
  protected readonly downloadHref = computed(() => {
    const view = this.view();
    return view.status === "unavailable" ? view.downloadHref : undefined;
  });
}
