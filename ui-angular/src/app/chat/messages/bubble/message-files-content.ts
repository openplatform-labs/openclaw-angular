import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type {
  AssistantAttachmentItem,
  AttachmentItem,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import type {
  AttachmentPresentation,
  OpenSidebar,
} from "../../media/attachments/message-attachment-model";
import {
  AssistantAttachments,
  MessageAttachment,
} from "../../media/attachments/message-attachments";
import { SentCommentAttachments } from "../comments/chat-sent-comments";

/** Loads on request, because it brings the players. */
@Component({
  selector: "app-message-files-content",
  imports: [AssistantAttachments, SentCommentAttachments],
  template: `
    <app-assistant-attachments
      [attachments]="files()"
      [options]="options()"
      [onOpenSidebar]="onOpenSidebar()"
      [inlinePlayback]="inlinePlayback()"
      [inlineComments]="inlineComments()"
      [sentComments]="sentComments"
      (assistantAttachmentLoaded)="onLoaded()?.()"
    />
    <ng-template #sentComments let-sent>
      <openclaw-chat-sent-comments
        [comments]="sent.comments"
        [inline]="sent.inline"
        [options]="sent.options"
        [resolve]="sent.resolve"
        [fallback]="sent.fallback"
      />
    </ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageFilesContent {
  readonly files = input.required<readonly AssistantAttachmentItem[]>();
  readonly options = input.required<ImageRenderOptions>();
  readonly onOpenSidebar = input<OpenSidebar>();
  readonly inlinePlayback = input<boolean>();
  readonly inlineComments = input<boolean>();
  readonly onLoaded = input<() => void>();
}

@Component({
  selector: "app-video-preview-content",
  imports: [MessageAttachment],
  template: `
    <app-message-attachment
      [item]="item()"
      [options]="options()"
      [onOpenSidebar]="onOpenSidebar()"
      [presentation]="presentation()"
      [gallery]="gallery()"
      [onPlay]="onPlay()"
      (assistantAttachmentLoaded)="onLoaded()?.()"
    />
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VideoPreviewContent {
  readonly item = input.required<AttachmentItem>();
  readonly options = input.required<ImageRenderOptions>();
  readonly onOpenSidebar = input<OpenSidebar>();
  readonly presentation = input<AttachmentPresentation>();
  readonly gallery = input<boolean>();
  readonly onPlay = input<() => void>();
  readonly onLoaded = input<() => void>();
}
