import { ChangeDetectionStrategy, Component, resource, signal } from "@angular/core";
import { normalizeMessage } from "@ui/lib/chat/message-normalizer.ts";
import { createPublicShareQr } from "@ui/lib/public-share-qr.ts";
import { projectMessageMedia } from "@ui/pages/chat/components/chat-message-media-projection.ts";
import { ChatSessionPublicQr } from "../../app/chat/header/sharing/chat-session-public-qr";
import { MessageImages, PairingQrNotices } from "../../app/chat/media/attachments";
import { CdsButton } from "../../app/shared/carbon/elements/button";
import { ImageLightbox, type ImageLightboxItem } from "../../app/shared/lightbox/image-lightbox";
import { QrCode } from "../../app/shared/ui/qr-code";
import { GalleryState } from "../gallery-state";

const LINKS = [
  "https://gateway.example.com/public/s/7JmQ2vX9",
  "https://gateway.example.com/public/s/9KpR4wZ1-a-longer-address-with-more-modules",
] as const;

function drawing(width: number, height: number, label: string): string {
  const unit = Math.min(width, height);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><pattern id="p" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#9aa5b1"/></pattern></defs><rect width="100%" height="100%" fill="#e8edf2"/><rect width="100%" height="100%" fill="url(#p)"/><circle cx="${width * 0.7}" cy="${height * 0.35}" r="${unit * 0.12}" fill="#c0392b"/><text x="${unit * 0.05}" y="${height - unit * 0.05}" font-size="${unit * 0.08}" font-family="sans-serif" fill="#1f2933">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const pictures: readonly ImageLightboxItem[] = [
  { src: drawing(1200, 800, "One"), title: "one.png" },
  { src: drawing(600, 1200, "Two"), title: "two.png" },
  { src: drawing(1600, 400, "Three"), title: "three.png" },
];
const videos: readonly ImageLightboxItem[] = ["first.mp4", "second.mp4"].map((title) => ({
  kind: "video",
  src: "data:video/mp4;base64,AAAA",
  originalSrc: `https://example.com/${title}`,
  title,
}));
const inGallery = (items: readonly ImageLightboxItem[], index: number): ImageLightboxItem => ({
  ...items[index]!,
  gallery: { index, items: items.map((item) => async () => item) },
});

/** The gateway sends the code as a finished picture. One is still valid, the other has expired. */
async function pairingReply() {
  const picture = await createPublicShareQr(LINKS[0]);
  const code = { type: "openclaw_pairing_qr", image_url: picture?.halftone, alt: "Pairing code" };
  const message = {
    role: "assistant",
    content: [
      { ...code, expiresAtMs: Date.now() + 3_600_000 },
      { ...code, expiresAtMs: Date.now() - 1 },
    ],
  };
  return projectMessageMedia(message, normalizeMessage(message).content);
}

/**
 * The states of a code that is still loading, or whose code did not arrive, need a held or an
 * aborted request for the chunk of `public-qr-picture`.
 */
@Component({
  selector: "gallery-qr-and-viewer",
  imports: [
    CdsButton,
    ChatSessionPublicQr,
    GalleryState,
    ImageLightbox,
    MessageImages,
    PairingQrNotices,
    QrCode,
  ],
  template: `
    <gallery-state label="QR code, as in the dialog that resets an OpenClaw ID, and larger">
      <div class="row">
        <app-qr-code id="qr-small" size="116px" label="Scan to approve" [value]="links[0]" />
        <app-qr-code id="qr-large" size="240px" label="Scan the long link" [value]="links[1]" />
      </div>
    </gallery-state>

    <gallery-state label="Public link of a session: with the claw, and plain where it is narrow">
      <div class="row">
        <div class="wide">
          <app-chat-session-public-qr id="public-wide" [url]="link()" />
        </div>
        <div class="narrow">
          <app-chat-session-public-qr id="public-narrow" [url]="link()" />
        </div>
      </div>
      <cds-button size="sm" kind="tertiary" id="other-link" (click)="changeLink()"
        >Another link</cds-button
      >
    </gallery-state>

    <gallery-state label="Pairing reply in the chat: a valid and an expired code">
      @if (pairing.value(); as media) {
        <app-message-images id="pairing" [images]="media.images" />
        <app-pairing-qr-notices [count]="media.expiredPairingQrCount" />
      }
    </gallery-state>

    <gallery-state label="Viewer">
      <div class="row">
        @for (example of viewers; track example.id) {
          <cds-button
            size="sm"
            kind="tertiary"
            [id]="example.id"
            (click)="shown.set(example.item)"
            >{{ example.label }}</cds-button
          >
        }
      </div>
    </gallery-state>

    <openclaw-image-lightbox
      description="A drawing with a red circle on a grid"
      [item]="shown()"
      (closeRequest)="shown.set(null)"
    />
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: start;
      margin-bottom: var(--space-2);
    }

    .wide {
      width: 280px;
    }

    .narrow {
      width: 200px;
    }

    .wide,
    .narrow {
      border: 1px solid var(--border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class QrAndViewerSection {
  protected readonly links = LINKS;
  protected readonly link = signal<string>(LINKS[0]);
  protected readonly pairing = resource({ loader: pairingReply });
  protected readonly shown = signal<ImageLightboxItem | null>(null);
  protected readonly viewers: readonly {
    readonly id: string;
    readonly label: string;
    readonly item: ImageLightboxItem;
  }[] = [
    { id: "viewer-picture", label: "Picture", item: pictures[0]! },
    { id: "viewer-gallery", label: "Gallery", item: inGallery(pictures, 1) },
    {
      id: "viewer-sharper",
      label: "Sharper picture on demand",
      item: {
        src: drawing(300, 200, "One"),
        title: "one.png",
        loadDisplayImage: async () => {
          await new Promise((resolve) => setTimeout(resolve, 600));
          return pictures[0]!;
        },
      },
    },
    { id: "viewer-videos", label: "Videos", item: inGallery(videos, 0) },
    {
      id: "viewer-files",
      label: "Picture and document",
      item: {
        ...pictures[0]!,
        gallery: {
          index: 0,
          filePreview: { initial: pictures[0]!, returnFocusTarget: globalThis.document.body },
          items: [
            async () => pictures[0]!,
            async () => ({
              src: "",
              title: "notes.md",
              document: { contents: "# Notes\n\nA **document** behind a picture." },
            }),
          ],
        },
      },
    },
  ];

  protected changeLink(): void {
    this.link.update((link) => (link === LINKS[0] ? LINKS[1] : LINKS[0]));
  }
}
