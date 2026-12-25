import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ImageRenderOptions } from "@ui/pages/chat/components/chat-message-media.ts";
import type { PositionedMedia } from "@ui/pages/chat/components/chat-message-media-markdown.ts";
import type { OpenSidebar } from "../../media/attachments/message-attachment-model";
import { MessageImages } from "../../media/attachments/message-images";
import { ChatClawHubCard } from "../../tools/rich-cards/clawhub/clawhub-card";
import { MessageFiles } from "./message-files";

export type OrderedMediaContext = {
  readonly options: ImageRenderOptions;
  readonly onOpenSidebar?: OpenSidebar;
  readonly onLoaded?: () => void;
  readonly agentId?: string;
  readonly sessionKey?: string;
};

/** A picture, file or recommendation at its place between the paragraphs of a reply. */
@Component({
  selector: "app-ordered-media",
  imports: [ChatClawHubCard, MessageFiles, MessageImages],
  template: `
    @if (card(); as card) {
      <openclaw-chat-clawhub-card
        class="chat-clawhub-install"
        [recommendation]="card"
        [agentId]="context().agentId"
        [sessionKey]="context().sessionKey"
      />
    } @else if (images().length > 0) {
      <app-message-images [images]="images()" [options]="context().options" />
    } @else {
      <app-message-files
        [files]="files()"
        [options]="context().options"
        [onOpenSidebar]="context().onOpenSidebar"
        [onLoaded]="context().onLoaded"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderedMedia {
  readonly item = input.required<PositionedMedia>();
  readonly context = input.required<OrderedMediaContext>();

  protected readonly card = computed(() => {
    const item = this.item();
    return item.type === "clawhub" ? item : undefined;
  });
  protected readonly images = computed(() => {
    const item = this.item();
    return item.type === "image" ? [item.image] : [];
  });
  protected readonly files = computed(() => {
    const item = this.item();
    return item.type === "image" || item.type === "clawhub" ? [] : [item];
  });
}
