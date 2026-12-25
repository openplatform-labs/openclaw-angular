import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import type {
  AssistantAttachmentItem,
  AttachmentItem,
  ImageBlock,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import {
  AssistantAttachmentStatusCard,
  AttachmentStateCard,
  CompactAttachmentCard,
  MessageImages,
  OmittedMedia,
  PairingQrNotices,
  type OmittedMediaItem,
} from "../../app/chat/media/attachments";
import {
  AssistantAttachments,
  MessageAttachment,
} from "../../app/chat/media/attachments/message-attachments";
import type {
  AttachmentPreviewModel,
  AttachmentTile,
  FilePreview,
} from "../../app/chat/composer-menus/attachments/attachment-preview";
import { AttachmentPreviewStrip } from "../../app/chat/composer-menus/attachments/attachment-preview-strip";
import type {
  CameraCapture,
  CameraView,
} from "../../app/chat/composer-menus/attachments/camera-capture";
import { CameraDialog } from "../../app/chat/composer-menus/attachments/camera-dialog";
import { Button } from "../../app/shared/ui/button";
import { GalleryState } from "../gallery-state";

const nothing = () => undefined;
const LONG_NAME =
  "Protocol of the meeting about the plans for next year, second part of three, final version 2.docx";

function paint(width: number, height: number, hue: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) {
    const sky = context.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, `hsl(${hue} 45% 40%)`);
    sky.addColorStop(1, `hsl(${hue + 40} 60% 72%)`);
    context.fillStyle = sky;
    context.fillRect(0, 0, width, height);
    context.fillStyle = `hsl(${hue + 180} 40% 25%)`;
    context.beginPath();
    context.moveTo(0, height);
    context.lineTo(width * 0.3, height * 0.45);
    context.lineTo(width * 0.55, height * 0.8);
    context.lineTo(width * 0.75, height * 0.55);
    context.lineTo(width, height);
    context.fill();
  }
  return canvas.toDataURL("image/png");
}
const picture = (width: number, height: number, hue: number, alt: string): ImageBlock => ({
  url: paint(width, height, hue),
  alt,
  width,
  height,
});
const blobOf = (url: string) =>
  new Blob([Uint8Array.from(atob(url.split(",")[1] ?? ""), (char) => char.charCodeAt(0))], {
    type: "image/png",
  });

/** What the gateway answers for an artifact, by its name. */
const gateway: ImageRenderOptions = {
  sessionKey: "agent:main:main",
  agentId: "main",
  onOpenImage: nothing,
  onFindWorkspaceFile: nothing,
  resolveArtifactDownload: async ({ artifactId }) => {
    if (artifactId?.startsWith("wait")) {
      return new Promise<never>(nothing);
    }
    if (artifactId?.startsWith("ok")) {
      const url = paint(720, 480, 150);
      return { url, blob: blobOf(url) };
    }
    return null;
  },
};

const file = (
  label: string,
  url: string,
  overrides: Partial<AttachmentItem["attachment"]> = {},
): AttachmentItem => ({
  type: "attachment",
  attachment: { kind: "document", label, url, ...overrides },
});
const stored = (state: "ok" | "wait" | "fail", label: string, overrides = {}) =>
  file(label, `/api/chat/media/outgoing/agent%3Amain%3Amain/${state}-${label}/full`, {
    artifactId: `${state}-${label}`,
    ...overrides,
  });
const failure = (label: string, code: string): AssistantAttachmentItem =>
  ({
    type: "attachment_error",
    attachment: { code, kind: "document", label },
  }) as AssistantAttachmentItem;
const textUrl = (text: string) => `data:text/plain;base64,${btoa(text)}`;

const common = (name: string) => ({
  id: name,
  removeLabel: `Remove ${name}`,
  disabled: false,
  remove: nothing,
});
const preview = (
  name: string,
  family: FilePreview["family"],
  detail: string,
  poster: string | null = null,
): FilePreview => ({ name, family, detail, poster: async () => poster });
const added = (name: string, type: "image" | "video" | "audio" | "file") => ({
  ...common(name),
  type,
  busy: false,
  failed: false,
});
const strip = (
  tiles: readonly AttachmentTile[],
  patch: Partial<AttachmentPreviewModel> = {},
): AttachmentPreviewModel => ({
  tiles,
  comments: [],
  commentsEditable: true,
  commentsDisabled: false,
  removeComments: nothing,
  disabled: false,
  ...patch,
});
const open = { label: "Open Lake.png", run: nothing };
const lake = paint(480, 320, 200);
const draft: readonly AttachmentTile[] = [
  { ...added("Lake.png", "image"), kind: "image", image: { src: lake, alt: "Lake", open } },
  {
    ...added("Tower.png", "image"),
    kind: "image",
    image: { src: paint(200, 480, 20), alt: "Tower", open },
  },
  {
    ...added(LONG_NAME, "file"),
    kind: "file",
    file: preview(LONG_NAME, "document", "DOCX"),
  },
  { ...added("notes.txt", "file"), kind: "file", file: preview("notes.txt", "text", "TXT") },
  {
    ...added("clip.mp4", "video"),
    kind: "file",
    file: preview("clip.mp4", "video", "MP4 · 12.4 MB", lake),
  },
  {
    ...added("old.avi", "video"),
    kind: "file",
    file: preview("old.avi", "video", "AVI · 3.1 MB"),
  },
  { ...added("Recording.wav", "audio"), kind: "audio", name: "Recording.wav", src: "data:," },
];
const compress = (name: string, preparation: object): AttachmentTile =>
  ({
    ...added(name, "video"),
    kind: "video-preparation",
    file: preview(name, "video", "MOV"),
    preparation,
  }) as AttachmentTile;

const cameraView = (patch: Partial<CameraView>): CameraView => ({
  stage: "live",
  title: "Take photo",
  hint: "Position the camera, then take a photo.",
  busy: false,
  notice: null,
  photoUrl: null,
  cameras: [],
  canChooseCamera: true,
  alternatives: [{ label: "Upload photo", icon: "image", disabled: false, run: nothing }],
  secondary: { label: "Cancel", disabled: false, run: nothing },
  primary: { label: "Take photo", disabled: false, run: nothing },
  ...patch,
});

@Component({
  imports: [
    AssistantAttachments,
    AssistantAttachmentStatusCard,
    AttachmentPreviewStrip,
    AttachmentStateCard,
    Button,
    CameraDialog,
    CompactAttachmentCard,
    GalleryState,
    MessageAttachment,
    MessageImages,
    OmittedMedia,
    PairingQrNotices,
  ],
  templateUrl: "./attachments.html",
  styles: `
    .messages {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
      max-width: 640px;
    }

    .person {
      display: grid;
      justify-items: end;
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }

    .tile {
      width: 320px;
      max-width: 100%;
      aspect-ratio: 16 / 9;
    }

    .composer {
      max-width: 640px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--card);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class AttachmentsGallery {
  protected readonly open = nothing;
  protected readonly options: ImageRenderOptions = { onOpenImage: nothing };
  protected readonly gateway = gateway;

  protected readonly pictures = [200, 20, 90, 280, 330].map((hue, index) =>
    picture(720, 480, hue, `Lake ${index + 1}`),
  );
  protected readonly wide = picture(1600, 300, 60, "A wide lake");
  protected readonly tall = picture(300, 1200, 120, "A tall tower");
  protected readonly tiny = picture(24, 24, 0, "An icon");
  protected readonly stored = (state: string): ImageBlock => ({
    artifactId: `${state}-picture`,
    fileName: "Lake.png",
    width: 720,
    height: 480,
  });

  protected readonly video = file("Survey of the lake.mp4", "data:video/mp4;base64,AAAA", {
    kind: "video",
    mimeType: "video/mp4",
    playback: "native",
  });
  protected readonly checkedVideo = stored("wait", "Checked.mp4", {
    kind: "video",
    mimeType: "video/mp4",
    playback: "native",
  });

  protected readonly files: AssistantAttachmentItem[] = [
    ["report.pdf", "application/pdf", 240_000],
    [LONG_NAME, undefined, 1_240_000],
    ["numbers.xlsx", undefined, 18_000],
    ["plans.pptx", undefined, 4_200_000],
    ["archive.zip", "application/zip", 82_000_000],
    ["main.ts", "text/plain", 2_100],
    ["unknown.bin", undefined, undefined],
  ].map(([label, mimeType, sizeBytes]) =>
    file(String(label), `https://files.example.test/${String(label)}`, {
      mimeType: mimeType as string | undefined,
      sizeBytes: sizeBytes as number | undefined,
    }),
  );
  protected readonly failures: AssistantAttachmentItem[] = [
    stored("fail", "gone.pdf"),
    failure("settings.toml", "unsupported-format"),
    failure("orders-large.zip", "file-too-large"),
    failure(LONG_NAME, "invalid-reference"),
  ];
  protected readonly omitted: OmittedMediaItem[] = [
    { type: "omitted_media", media: { kind: "image", sizeBytes: 9_800_000 } },
  ];
  protected readonly texts: AssistantAttachmentItem[] = [
    file(
      "pasted-text-1.txt",
      textUrl("The first words of a long text that was pasted into the message field, and more."),
      { mimeType: "text/plain" },
    ),
    stored("wait", "pasted-text-2.txt", { mimeType: "text/plain" }),
    file("report.pdf", "https://files.example.test/report.pdf", {
      mimeType: "application/pdf",
      sizeBytes: 240_000,
    }),
  ];

  protected readonly draft = strip(draft);
  protected readonly locked = strip(
    draft.slice(0, 4).map((tile) => ({ ...tile, disabled: true })),
    { disabled: true },
  );
  protected readonly progress = strip([
    { ...added("one.png", "image"), busy: true, kind: "reading", progress: undefined },
    { ...added("two.png", "image"), busy: true, kind: "reading", progress: 0.6 },
    { ...added("three.pdf", "file"), busy: true, kind: "reading", progress: 0.3 },
    compress("offer.mov", {
      state: "offer",
      action: {
        text: "Compress video",
        label: "Compress offer.mov",
        hint: "Makes the file small enough to send",
        run: nothing,
      },
    }),
    { ...compress("busy.mov", { state: "compressing", progress: 0.4, status: "Compressing 40%" }) },
    {
      ...compress("failed.mov", {
        state: "error",
        error: "This video could not be compressed.",
        action: { text: "Retry", label: "Retry failed.mov", hint: "", run: nothing },
      }),
      failed: true,
    } as AttachmentTile,
  ]);
  protected readonly texted = strip(
    [
      { ...common("Current page"), kind: "context", name: "Current page: Pricing" },
      {
        ...common("Pricing"),
        kind: "annotation",
        name: "Pricing",
        regions: "2 marked regions",
        groupLabel: "Marked page Pricing",
        image: { src: lake, alt: "Pricing", open },
        registerFocus: () => undefined,
      },
      {
        ...common("pasted"),
        kind: "pasted-text",
        source: {
          src: textUrl("The first words of a long text that was pasted into the message field."),
          sizeBytes: 90,
          scope: "",
        },
        actions: {
          open: nothing,
          restore: nothing,
          restoreLabel: "Show in text field",
          remove: nothing,
          removeLabel: "Remove pasted text",
          disabled: false,
        },
      } as unknown as AttachmentTile,
    ],
    {
      comments: [
        { id: "one", mimeType: "text/plain" },
        { id: "two", mimeType: "text/plain" },
      ],
    },
  );

  protected readonly camera = signal<
    { readonly name: string; readonly capture: CameraCapture } | undefined
  >(undefined);
  protected readonly cameras = Object.entries({
    asking: cameraView({
      stage: "requesting",
      busy: true,
      notice: { role: "status", text: "Waiting for the camera…" },
      primary: { label: "Take photo", disabled: true, run: nothing },
    }),
    live: cameraView({
      cameras: [
        { id: "front", label: "FaceTime camera", selected: true },
        { id: "desk", label: "Desk camera", selected: false },
      ],
    }),
    review: cameraView({
      stage: "review",
      hint: "Use this photo or take another one.",
      photoUrl: paint(960, 720, 200),
      secondary: { label: "Retake", disabled: false, run: nothing },
      primary: { label: "Use photo", disabled: false, run: nothing },
    }),
    failed: cameraView({
      stage: "error",
      notice: {
        role: "alert",
        title: "Camera not available",
        text: "Couldn’t access your camera. Check camera access in your browser and system settings, then try again.",
      },
      alternatives: [
        { label: "Upload photo", icon: "image", disabled: false, run: nothing },
        { label: "Use device camera", icon: "camera", disabled: false, run: nothing },
      ],
      primary: { label: "Try again", disabled: false, run: nothing },
    }),
  }).map(([name, view]) => ({
    name,
    capture: {
      view: signal(view),
      show: nothing,
      close: () => this.camera.set(undefined),
      chooseCamera: nothing,
      attachVideo: () => nothing,
    } satisfies CameraCapture,
  }));
}
