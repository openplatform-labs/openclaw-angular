import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CompactAttachmentCard } from "../attachments/compact-attachment-card";
import { createSvgPreview } from "./svg-preview";

registerEnglishCatalog(registerChatMediaEnglish);

/**
 * Shows an SVG file as a picture, which cannot run its scripts, or as a download.
 *
 * Port of ui/src/pages/chat/components/chat-svg-attachment.tsx.
 */
@Component({
  selector: "openclaw-chat-svg-attachment",
  imports: [CompactAttachmentCard, TranslatePipe],
  template: `
    @let view = preview.view();
    @if (view.status === "ready") {
      <button
        type="button"
        class="chat-message-image-button"
        [attr.aria-label]="'chat.imageLightbox.open' | t: { title: label() }"
        (click)="open()"
      >
        <img
          class="chat-message-image"
          [src]="view.url"
          [alt]="label()"
          (load)="preview.imageLoaded()"
          (error)="preview.imageFailed(view.url)"
        />
      </button>
    } @else if (view.status === "failed") {
      <app-compact-attachment-card
        kind="document"
        [label]="label()"
        [mimeType]="mimeType()"
        [sizeBytes]="sizeBytes()"
        [downloadHref]="downloadHref()"
        [onExpand]="onExpand()"
      />
    }
  `,
  styleUrl: "../attachments/styles/message-images.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSvgAttachment {
  readonly src = input("");
  /** Names the file apart from its ticket. */
  readonly sourceIdentity = input("");
  readonly label = input("");
  readonly mimeType = input("image/svg+xml");
  readonly sizeBytes = input<number>();
  readonly downloadHref = input<string>();
  /** Shows the picture in a viewer, which calls `release` when it no longer needs the address. */
  readonly onOpen = input<(src: string, release: () => void) => void>();
  /** Opens the file elsewhere when it cannot be shown. */
  readonly onExpand = input<() => void>();
  /** The final size is known: the picture loaded or it cannot be shown. */
  readonly mediaLoaded = output();

  /** This element has no box of its own. */
  private readonly surroundings = signal<Element | undefined>(undefined);
  protected readonly preview = createSvgPreview(
    () => ({
      src: this.src(),
      sourceIdentity: this.sourceIdentity(),
      sizeBytes: this.sizeBytes(),
    }),
    {
      element: this.surroundings,
      onOpen: (url, release) => this.onOpen()?.(url, release),
      onMediaLoaded: () => this.mediaLoaded.emit(),
    },
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => this.surroundings.set(host.parentElement ?? host));
  }

  protected open(): void {
    if (this.onOpen()) {
      this.preview.open();
    }
  }
}
