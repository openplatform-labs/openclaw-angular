import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type {
  AssistantAttachmentItem,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import type { OpenSidebar } from "../../media/attachments/message-attachment-model";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";

const content = lazyComponent(() =>
  import("./message-files-content").then((module) => module.MessageFilesContent),
);

/** The files of a message. Their code, with the players, loads with the first file. */
@Component({
  selector: "app-message-files",
  imports: [ChatImportBoundary],
  template: `
    @if (files().length > 0) {
      <app-chat-import-boundary [source]="content" [inputs]="inputs()" />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageFiles {
  readonly files = input.required<readonly AssistantAttachmentItem[]>();
  readonly options = input.required<ImageRenderOptions>();
  readonly onOpenSidebar = input<OpenSidebar>();
  /** Off in the messages of a person, where files are rows. */
  readonly inlinePlayback = input<boolean>();
  readonly inlineComments = input<boolean>();
  /** A player or picture has its final size. */
  readonly onLoaded = input<() => void>();

  protected readonly content = content;
  protected readonly inputs = computed(() => ({
    files: this.files(),
    options: this.options(),
    onOpenSidebar: this.onOpenSidebar(),
    inlinePlayback: this.inlinePlayback(),
    inlineComments: this.inlineComments(),
    onLoaded: this.onLoaded(),
  }));
}
