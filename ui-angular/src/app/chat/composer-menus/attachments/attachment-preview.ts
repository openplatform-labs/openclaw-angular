import { computed, type Signal } from "@angular/core";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { formatBytes } from "@ui/lib/agents/display.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  getChatAttachmentPreviewUrl,
  getChatAttachmentVideoPosterUrl,
} from "@ui/pages/chat/attachment-payload-store.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import {
  currentAttachments,
  removeDraftAttachment,
} from "@ui/pages/chat/components/chat-attachment-draft.ts";
import { resolveAttachmentFileIcon } from "@ui/pages/chat/components/chat-attachment-file-icon.ts";
import type { ChatAttachmentRead } from "@ui/pages/chat/components/chat-attachment-reads.ts";
import { isPastedTextAttachment } from "@ui/pages/chat/pasted-text-card.ts";
import type { AttachmentFileView } from "../../media/attachments/compact-attachment-file";
import {
  pastedTextActions,
  pastedTextSource,
  removeAttachmentLabel,
  type PastedTextActions,
  type PastedTextSource,
} from "./pasted-text";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMediaEnglish);

type Removable = {
  readonly id: string;
  readonly removeLabel: string;
  readonly disabled: boolean;
  remove(): void;
};

export type ImagePreview = {
  readonly src: string;
  readonly alt: string;
  /** Undefined where there is no lightbox. */
  readonly open: { readonly label: string; run(): void } | undefined;
};

/** A video that must become smaller before it can be sent. */
export type VideoPreparation = {
  readonly state: "offer" | "compressing" | "error";
  /** Of the compression, from 0 to 1. */
  readonly progress: number;
  /** Announced while it runs. */
  readonly status: string | undefined;
  readonly action:
    | {
        readonly text: string;
        readonly label: string | undefined;
        readonly hint: string | undefined;
        run(): void;
      }
    | undefined;
  readonly error: string | undefined;
};

export type FilePreview = Required<AttachmentFileView>;

/** The files that a person added, apart from pasted texts. */
type AddedFile = {
  readonly type: "image" | "video" | "audio" | "file";
  /** It is read or made smaller. */
  readonly busy: boolean;
  readonly failed: boolean;
};

export type AttachmentTile = Removable &
  (
    | {
        readonly kind: "annotation";
        readonly name: string;
        readonly groupLabel: string;
        readonly regions: string;
        readonly image: ImagePreview | undefined;
        /** Lets the page focus the card. Call it with its first button. */
        registerFocus(button: HTMLButtonElement): (() => void) | undefined;
      }
    /** The state of the page that a plugin or the browser panel added. */
    | { readonly kind: "context"; readonly name: string }
    | {
        readonly kind: "pasted-text";
        readonly source: PastedTextSource;
        readonly actions: PastedTextActions;
      }
    | (AddedFile &
        (
          | {
              readonly kind: "reading";
              /** From 0 to 1. Undefined when it is not known. */
              readonly progress: number | undefined;
            }
          | {
              readonly kind: "video-preparation";
              readonly file: FilePreview;
              readonly preparation: VideoPreparation;
            }
          | { readonly kind: "image"; readonly image: ImagePreview }
          | { readonly kind: "audio"; readonly name: string; readonly src: string }
          | { readonly kind: "file"; readonly file: FilePreview }
        ))
  );

/** What the strip above the message field shows. */
export interface AttachmentPreviewModel {
  readonly tiles: readonly AttachmentTile[];
  /** Selected text with a comment, which the strip shows as one chip in front. */
  readonly comments: readonly ChatAttachment[];
  readonly commentsEditable: boolean;
  /** Also when the chat was replaced while it showed. */
  readonly commentsDisabled: boolean;
  removeComments(): void;
  /** Everything is quiet, because the message is sent or the composer is locked. */
  readonly disabled: boolean;
}

const videoTarget = ({ fileName }: ChatAttachment) =>
  fileName?.split(/[\\/]/u).at(-1)?.trim().replace(/\s+/gu, " ") ||
  t("chat.attachments.attachedFile");

const isVideo = ({ mimeType }: ChatAttachment) => mimeType.startsWith("video/");

const fileType = ({ mimeType }: ChatAttachment): AddedFile["type"] =>
  (["image", "video", "audio"] as const).find((type) => mimeType.startsWith(`${type}/`)) ?? "file";

function imagePreview(
  attachment: ChatAttachment,
  alt: string,
  title: string,
  onOpenImage: ((item: ImageLightboxItem) => void) | undefined,
): ImagePreview | undefined {
  const src = getChatAttachmentPreviewUrl(attachment);
  return src
    ? {
        src,
        alt,
        open: onOpenImage && {
          label: t("chat.imageLightbox.open", { title }),
          run: () => onOpenImage({ src, title }),
        },
      }
    : undefined;
}

function filePreview(attachment: ChatAttachment): FilePreview {
  const { fileName, mimeType, sizeBytes } = attachment;
  const { family, extensionLabel } = resolveAttachmentFileIcon(fileName ?? "attachment", mimeType);
  return {
    name: fileName ?? t("chat.attachments.attachedFile"),
    family,
    detail:
      family === "video" && sizeBytes !== undefined
        ? `${extensionLabel} · ${formatBytes(sizeBytes)}`
        : extensionLabel,
    poster: async () => (await getChatAttachmentVideoPosterUrl(attachment)) ?? null,
  };
}

function videoPreparation(read: ChatAttachmentRead, retryLabel: string): VideoPreparation {
  const { attachment, preparation, errorMessage, progress = 0 } = read;
  const failed = read.state === "error";
  return {
    state: failed ? "error" : (preparation ?? "offer"),
    progress,
    status:
      preparation === "compressing"
        ? t("chat.attachments.compressing", { progress: String(Math.floor(progress * 100)) })
        : undefined,
    action:
      preparation === "compressing"
        ? undefined
        : {
            text: t(
              failed ? "chat.attachments.retryCompression" : "chat.attachments.compressToFit",
            ),
            label: failed ? retryLabel : undefined,
            hint: failed ? undefined : t("chat.attachments.compressionHint"),
            run: () => read.compress?.(),
          },
    error: failed
      ? t(errorMessage ?? "chat.attachments.readFailed", {
          names: attachment.fileName ?? t("chat.attachments.attachedFile"),
          more: "",
        })
      : undefined,
  };
}

function annotationTile(
  attachment: ChatAttachment,
  annotation: NonNullable<ChatAttachment["browserAnnotation"]>,
  props: ChatAttachmentControlsProps,
  controls: () => ChatAttachmentControlsProps,
): AttachmentTile {
  const { markedRegionCount: count } = annotation;
  const name =
    annotation.title.trim() ||
    annotation.displayUrl.trim() ||
    attachment.fileName ||
    t("chat.attachments.attachedFile");
  return {
    kind: "annotation",
    id: attachment.id,
    name,
    groupLabel: `${t("chat.composer.browserAnnotation")}: ${name}`,
    regions: t(
      count === 1
        ? "chat.composer.browserAnnotationRegion"
        : "chat.composer.browserAnnotationRegions",
      { count: String(count) },
    ),
    image: imagePreview(
      attachment,
      t("chat.composer.browserAnnotationPreview"),
      name,
      props.onOpenImage,
    ),
    registerFocus: (button) => controls().registerBrowserAnnotationFocus?.(attachment.id, button),
    removeLabel: t("chat.composer.removeBrowserAnnotation", { name }),
    disabled: props.disabled === true,
    remove() {
      const { onRemoveAttachment } = controls();
      if (onRemoveAttachment) {
        onRemoveAttachment(attachment);
      } else {
        removeDraftAttachment(attachment, controls());
      }
    },
  };
}

function attachmentTile(
  read: ChatAttachmentRead,
  controls: () => ChatAttachmentControlsProps,
  retryLabel: string,
): AttachmentTile {
  const { attachment, state } = read;
  const { fileName, mimeType } = attachment;
  const props = controls();
  if (!attachment.workContext && attachment.browserAnnotation) {
    return annotationTile(attachment, attachment.browserAnnotation, props, controls);
  }
  const common: Removable = {
    id: attachment.id,
    removeLabel: removeAttachmentLabel(attachment),
    disabled: props.disabled === true,
    remove() {
      controls().attachmentReads?.remove(read);
      removeDraftAttachment(attachment, controls());
    },
  };
  if (attachment.workContext) {
    return { ...common, kind: "context", name: fileName ?? "" };
  }
  if (isPastedTextAttachment(attachment)) {
    const actions = pastedTextActions(attachment, controls);
    return {
      ...common,
      kind: "pasted-text",
      source: pastedTextSource(attachment),
      actions,
      remove: actions.remove,
    };
  }
  const added: Removable & AddedFile = {
    ...common,
    type: fileType(attachment),
    busy: state === "reading" && read.preparation !== "offer",
    failed: state === "error",
  };
  if (read.preparation || (read.errorMessage && isVideo(attachment))) {
    return {
      ...added,
      kind: "video-preparation",
      file: filePreview(attachment),
      preparation: videoPreparation(read, retryLabel),
    };
  }
  if (state === "reading") {
    return { ...added, kind: "reading", progress: read.progress };
  }
  const image = mimeType.startsWith("image/")
    ? imagePreview(
        attachment,
        fileName?.trim() || t("chat.composer.attachmentPreview"),
        fileName?.trim() || t("chat.imageLightbox.untitled"),
        props.onOpenImage,
      )
    : undefined;
  if (image) {
    return { ...added, kind: "image", image };
  }
  const src = mimeType.startsWith("audio/") ? getChatAttachmentPreviewUrl(attachment) : null;
  return src
    ? { ...added, kind: "audio", name: fileName || t("chat.attachments.audio"), src }
    : { ...added, kind: "file", file: filePreview(attachment) };
}

/**
 * The attachments of a draft above its message field. Null without any.
 *
 * Port of ui/src/pages/chat/components/chat-attachment-preview-strip.tsx and the entries of
 * chat-attachments.tsx. `controls` returns a new object after each change of a read.
 */
export function createAttachmentPreview(
  controls: Signal<ChatAttachmentControlsProps>,
): Signal<AttachmentPreviewModel | null> {
  return computed(() => {
    const props = controls();
    const attachments = currentAttachments(props);
    const reads: readonly ChatAttachmentRead[] =
      props.attachmentReads?.project(attachments) ??
      attachments.map((attachment) => ({ attachment, state: "ready" }));
    if (reads.length === 0) {
      return null;
    }
    const shown = reads.filter(({ attachment }) => !attachment.selectionAnnotation);
    const videos = shown.filter(({ attachment }) => isVideo(attachment));
    const retryLabel = (attachment: ChatAttachment, index: number) => {
      const action = t("chat.attachments.retryCompression");
      const name = videoTarget(attachment);
      return videos.filter((read) => videoTarget(read.attachment) === name).length > 1
        ? t("chat.attachments.retryCompressionForAttachment", {
            action,
            position: String(index + 1),
            count: String(shown.length),
            name,
          })
        : `${action}: ${name}`;
    };
    const comments = attachments.filter((attachment) => attachment.selectionAnnotation);
    return {
      tiles: shown.map((read, index) =>
        attachmentTile(read, controls, retryLabel(read.attachment, index)),
      ),
      comments,
      commentsEditable: props.commentsEditable !== false,
      commentsDisabled: Boolean(props.disabled || props.readSignal?.aborted),
      removeComments: () => {
        for (const comment of comments) {
          removeDraftAttachment(comment, controls());
        }
      },
      disabled: props.disabled === true,
    };
  });
}

/** What a screen reader hears while files are read. Empty when there is nothing to say. */
export function attachmentReadStatus(controls: ChatAttachmentControlsProps): string {
  const reads = controls.attachmentReads;
  const pending = reads?.pendingReads ?? 0;
  return (
    reads?.videoPreparationStatus?.message ??
    (pending > 0
      ? t(
          pending === 1
            ? "chat.composer.preparingAttachmentCount"
            : "chat.composer.preparingAttachmentsCount",
          { count: String(pending) },
        )
      : "")
  );
}
