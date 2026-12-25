import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { isInlineImageSource } from "@ui/lib/chat/message-extract.ts";
import { chatImageDisplayKey } from "@ui/lib/chat/row-display-facts.ts";
import type { ChatImagePreviewSize } from "@ui/pages/chat/components/chat-image-preview-size.ts";
import { chatImageRenditionWidth } from "@ui/pages/chat/components/chat-image-rendition.ts";
import { withMessageImageGallery } from "@ui/pages/chat/components/chat-message-image-open.ts";
import { isCanonicalInboundMediaSource } from "@ui/pages/chat/components/chat-message-local-media.ts";
import type {
  ImageBlock,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import type { ChatRowDisplay } from "@ui/lib/chat/row-display-facts.ts";
import { MessageImage } from "./message-image";
import { ChatRowDisplayDirective } from "./row-display";

type ImageSlot = {
  readonly image: ImageBlock;
  readonly key: symbol;
  readonly options: ImageRenderOptions;
  readonly thumbnail: Blob | undefined;
  readonly displayScope: string | undefined;
  readonly displayKey: string | undefined;
};

/**
 * Keeps the element of each picture while the message changes around it: when the gateway confirms a
 * sent message, its pictures take the places of the local ones, in the order of their upload.
 */
function createImageSlots(
  images: () => readonly ImageBlock[],
  options: () => ImageRenderOptions | undefined,
  display: () => ChatRowDisplay | undefined,
): () => readonly ImageSlot[] {
  let slots: readonly ImageSlot[] = [];
  let scope = "";
  let policyKey: string | undefined;
  let canonicalMessageKey: string | undefined;
  let localSubmission = false;
  return computed(() => {
    const current = images();
    const settings = options();
    const row = display()?.read();
    const nextScope = JSON.stringify([
      settings?.connectionEpoch,
      settings?.authToken?.trim(),
      settings?.resourceBasePath,
      settings?.sessionKey,
      settings?.agentId,
    ]);
    const continuing =
      scope === nextScope &&
      (!localSubmission || settings?.localSubmission !== false) &&
      (canonicalMessageKey === settings?.canonicalMessageKey ||
        (localSubmission && !canonicalMessageKey));
    const nextLocalSubmission = continuing ? localSubmission : settings?.localSubmission === true;
    const adoptingSlots =
      continuing &&
      nextLocalSubmission &&
      current.length === slots.length &&
      slots.every(({ image }) => isInlineImageSource(image.url)) &&
      current.every((image) => image.factIndex !== undefined);
    const previousImages = adoptingSlots
      ? current.toSorted((left, right) => (left.factIndex ?? 0) - (right.factIndex ?? 0))
      : slots.map(({ image }) => image);
    const previousKeys = new Map(
      previousImages.map((image, index) => [image.factIndex, slots[index]?.key]),
    );
    const imageOptions = withMessageImageGallery(settings, current);
    slots = current.map((image, index) => {
      const slot = slots[index];
      const displayKey = row && chatImageDisplayKey(image, chatImageRenditionWidth("inline"));
      const thumbnail = displayKey ? row.facts?.images?.[displayKey]?.thumbnail : undefined;
      const sameDisplay =
        thumbnail !== undefined &&
        slot?.thumbnail === thumbnail &&
        slot.displayScope === row?.scope &&
        slot.displayKey === displayKey;
      const sameScope = !slot?.thumbnail || slot.displayScope === row?.scope;
      const previous =
        image.factIndex !== undefined
          ? previousKeys.get(image.factIndex)
          : slot?.image.factIndex === undefined
            ? slot?.key
            : undefined;
      const preservePresentation =
        policyKey === settings?.policyKey ||
        isInlineImageSource(image.url) ||
        (image.url !== undefined && isCanonicalInboundMediaSource(image.url));
      const kept =
        sameScope && ((continuing && preservePresentation) || sameDisplay) ? previous : undefined;
      return {
        image,
        key: kept ?? Symbol("image-slot"),
        options: imageOptions,
        thumbnail,
        displayScope: thumbnail ? row?.scope : undefined,
        displayKey: thumbnail ? displayKey : undefined,
      };
    });
    scope = nextScope;
    policyKey = settings?.policyKey;
    canonicalMessageKey = settings?.canonicalMessageKey;
    localSubmission =
      nextLocalSubmission &&
      !(settings?.canonicalMessageKey && current.every((image) => image.factIndex !== undefined));
    return slots;
  });
}

/**
 * The pictures of a message: one large, or a gallery. Previews of videos go inside as content,
 * each an element with the classes `chat-image-frame chat-video-preview`, and are counted:
 *
 *     <app-message-images #images [images]="state().images" [options]="options()" [previews]="videos().length">
 *       @for (video of videos(); track video.id) {
 *         <div class="chat-image-frame chat-video-preview">… [gallery]="images.gallery()" …</div>
 *       }
 *     </app-message-images>
 *
 * Without any picture it shows nothing, but an `@if` around it keeps the spacing of the bubble.
 * `[appChatRowDisplay]` around it makes known pictures show at once.
 *
 * Port of MessageImages in ui/src/pages/chat/components/chat-message-images-solid.tsx.
 */
@Component({
  selector: "app-message-images",
  imports: [MessageImage],
  template: `
    @for (slot of slots(); track slot.key) {
      <app-message-image
        [image]="slot.image"
        [options]="slot.options"
        [previewBounds]="previewBounds()"
      />
    }
    <ng-content />
  `,
  host: {
    "[class.chat-message-images]": "count() > 0",
    "[class.chat-message-images--single]": "count() === 1",
    "[class.chat-message-images--gallery]": "gallery()",
    "[class.chat-message-images--two-column]": "count() === 2 || count() === 4",
    "[class.chat-message-images--five]": "count() === 5",
    "[hidden]": "count() === 0",
  },
  styleUrls: ["./styles/message-images.css", "./styles/message-images-user.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageImages {
  readonly images = input.required<readonly ImageBlock[]>();
  readonly options = input<ImageRenderOptions>();
  readonly previewBounds = input<ChatImagePreviewSize>();
  /** How many previews of videos are inside. */
  readonly previews = input(0);

  private readonly display = inject(ChatRowDisplayDirective, { optional: true });
  protected readonly slots = createImageSlots(this.images, this.options, () =>
    this.display?.appChatRowDisplay(),
  );
  protected readonly count = computed(() => this.images().length + this.previews());
  /** More than one picture or video, which makes each a small tile. */
  readonly gallery = computed(() => this.count() > 1);
}
