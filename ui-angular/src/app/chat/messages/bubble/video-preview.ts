import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import type {
  AttachmentItem,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import type { OpenSidebar } from "../../media/attachments/message-attachment-model";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { injectPresented } from "../../tools/cards/presented";
import { presentationSignal } from "../../transcript/view/presentation-signal";

const content = lazyComponent(() =>
  import("./message-files-content").then((module) => module.VideoPreviewContent),
);

/**
 * A video that a person sent, as one of the pictures of the message. A click plays it in its
 * place. It stops when another view covers the transcript, or when another video takes the place.
 */
@Component({
  selector: "app-chat-video-preview",
  imports: [ChatImportBoundary],
  template: `
    @if (presented()) {
      <app-chat-import-boundary [source]="content" [inputs]="inputs()" />
    }
  `,
  host: {
    class: "chat-image-frame chat-video-preview",
    "[class.chat-video-preview--active]": "playing()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatVideoPreview {
  readonly item = input.required<AttachmentItem>();
  readonly options = input.required<ImageRenderOptions>();
  readonly onOpenSidebar = input<OpenSidebar>();
  /** One of several. */
  readonly gallery = input(false);
  readonly transcriptVisible = input<PresentationValue>();
  readonly onLoaded = input<() => void>();

  protected readonly content = content;
  private readonly rowPresented = injectPresented();
  private readonly visible = presentationSignal(() => this.transcriptVisible() ?? true);
  protected readonly presented = computed(() => this.rowPresented() && this.visible());
  protected readonly playing = linkedSignal({
    source: () => [this.item().attachment.url, this.presented()].join(" "),
    computation: () => false,
  });
  protected readonly inputs = computed(() => ({
    item: this.item(),
    options: this.options(),
    onOpenSidebar: this.onOpenSidebar(),
    presentation: this.playing() ? "inline" : "preview",
    gallery: this.gallery(),
    onPlay: () => this.playing.set(true),
    onLoaded: this.onLoaded(),
  }));
}
