import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  isCrossOriginHttpSource,
  safeAttachmentHref,
  safeMediaAttachmentHref,
  safePlainTextAttachmentHref,
} from "@ui/pages/chat/components/chat-attachment-href.ts";
import type { AttachmentAdmission } from "@ui/pages/chat/components/chat-message-attachment-admission-model.ts";
import { isManagedOutgoingMediaSource } from "@ui/pages/chat/components/chat-message-attachment-availability.ts";
import {
  readAttachmentSource,
  resolveAttachmentSidebarSource,
  resolveAttachmentSource,
} from "@ui/pages/chat/components/chat-message-attachment-source.ts";
import { attachmentFailureReason } from "@ui/pages/chat/components/chat-message-attachment-status.ts";
import {
  isCanonicalInboundMediaSource,
  isLocalAssistantAttachmentSource,
} from "@ui/pages/chat/components/chat-message-local-media.ts";
import { resolveAttachmentImageKind } from "@ui/pages/chat/components/chat-message-media-projection.ts";
import type {
  AssistantAttachmentItem,
  AttachmentItem,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { isSentPastedTextAttachment } from "@ui/pages/chat/components/chat-pasted-text.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { videoLightboxItem } from "@ui/pages/chat/components/chat-video-lightbox-source.ts";
import { attachmentScope } from "./attachment-admission";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMediaEnglish);

/** In the text with its player, as a row, or as a tile among the pictures. */
export type AttachmentPresentation = "inline" | "card" | "preview";
export type OpenSidebar = (content: SidebarContent) => void;

/** Searches the files of the agent for a file that was too large to be sent. */
export function attachmentFileSearch(
  item: AssistantAttachmentItem,
  options: ImageRenderOptions,
): (() => void) | undefined {
  const { onFindWorkspaceFile, sessionKey, agentId } = options;
  if (
    item.type !== "attachment_error" ||
    item.attachment.code !== "file-too-large" ||
    !sessionKey?.trim() ||
    !onFindWorkspaceFile
  ) {
    return undefined;
  }
  const name = item.attachment.label.trim();
  return !name || /^Attachment [1-9][0-9]*$/u.test(name)
    ? undefined
    : () => onFindWorkspaceFile({ name, sessionKey, agentId });
}

export const attachmentErrorReason = (item: AssistantAttachmentItem): string | undefined =>
  item.type === "attachment_error" ? attachmentFailureReason(item.attachment.code) : undefined;

/** Opens a video in the lightbox, with the other videos of the chat beside it. */
function videoOpener(
  item: AttachmentItem,
  options: ImageRenderOptions,
  originalSrc: string | undefined,
): ((src: string) => void) | undefined {
  const { onRequestOpenImage, onOpenImage } = options;
  if (item.attachment.kind !== "video" || !onOpenImage || !originalSrc) {
    return undefined;
  }
  const videoItem = (video: AttachmentItem["attachment"], messageId = options.messageId) =>
    videoLightboxItem(
      video,
      (onMediaChange) => resolveAttachmentSource(video, { ...options, messageId, onMediaChange }),
      options.mediaOwner,
    );
  return (src) => {
    const requestVersion = onRequestOpenImage?.();
    const membership = options.galleryVideos?.(item);
    const gallery =
      membership && membership.index >= 0 && membership.items.length > 1
        ? {
            index: membership.index,
            items: membership.items.map(
              ({ attachment, messageId }) =>
                () =>
                  Promise.resolve(videoItem(attachment, messageId)),
            ),
          }
        : undefined;
    onOpenImage(
      { ...videoItem(item.attachment), src, originalSrc, ...(gallery && { gallery }) },
      requestVersion,
    );
  };
}

/** Asks the stores for the address of the file, unless it still waits to be admitted. */
export function prepareAttachment(input: {
  readonly item: AttachmentItem;
  readonly options: ImageRenderOptions;
  readonly onOpenSidebar: OpenSidebar | undefined;
  readonly presentation: AttachmentPresentation | undefined;
  readonly admission: AttachmentAdmission | undefined;
}) {
  const { item, options, admission, onOpenSidebar } = input;
  const { attachment } = item;
  const pastedText = input.presentation === "card" && isSentPastedTextAttachment(item);
  const resolved = admission?.observeElement
    ? undefined
    : resolveAttachmentSource(attachment, options);
  const media = resolved?.status === "available" ? resolved.source : undefined;
  const attachmentUrl = media?.src ?? "";
  const safeAttachmentUrl =
    attachment.kind === "audio" || attachment.kind === "video"
      ? safeMediaAttachmentHref(attachmentUrl, attachment.kind)
      : pastedText
        ? safePlainTextAttachmentHref(attachmentUrl)
        : safeAttachmentHref(attachmentUrl);
  const hasLiveSidebarSource =
    isLocalAssistantAttachmentSource(attachment.url) ||
    (isManagedOutgoingMediaSource(attachment.url) &&
      Boolean(attachment.artifactId && options.resolveArtifactDownload));
  const openAttachmentSidebar =
    onOpenSidebar && (hasLiveSidebarSource || safeAttachmentUrl || pastedText)
      ? () =>
          onOpenSidebar({
            kind: "attachment",
            attachmentKind: attachment.kind,
            title: attachment.label,
            ...(hasLiveSidebarSource ? {} : { src: safeAttachmentUrl }),
            mimeType: attachment.mimeType,
            ...(pastedText ? { plainText: true } : {}),
            sourceIdentity: attachment.url,
            readForAttachment: (runtime, signal, maxBytes) =>
              readAttachmentSource(
                attachment,
                { ...options, ...runtime, messageId: options.messageId },
                signal,
                maxBytes,
              ),
            playback: media?.playback,
            authToken: media?.authToken,
            sizeBytes: media?.sizeBytes,
            durationMs: media?.durationMs,
            width: media?.width,
            height: media?.height,
            voiceNote: attachment.isVoiceNote === true,
            ...(hasLiveSidebarSource
              ? {
                  resolveSource: (onMediaChange, runtime) =>
                    resolveAttachmentSidebarSource(attachment, {
                      ...runtime,
                      messageId: options.messageId,
                      onMediaChange,
                    }),
                }
              : {}),
          })
      : undefined;
  return {
    attachment,
    pastedText,
    imageAttachment: resolveAttachmentImageKind(attachment) === "svg",
    resolved,
    media,
    attachmentUrl,
    safeAttachmentUrl,
    openVideoOverlay: videoOpener(item, options, safeAttachmentUrl),
    openAttachmentSidebar,
  };
}

export type PreparedAttachment = ReturnType<typeof prepareAttachment>;

/** The address of a pasted text that the page itself may read. */
export function pastedTextAddress({ safeAttachmentUrl }: PreparedAttachment): string | undefined {
  return safeAttachmentUrl && !isCrossOriginHttpSource(safeAttachmentUrl)
    ? safeAttachmentUrl
    : undefined;
}

export const attachmentTitle = ({ attachment }: PreparedAttachment): string =>
  attachment.label.trim() || t("chat.imageLightbox.untitled");

/** QuickTime videos of a sent message, whose first picture is read from the file itself. */
export const quickTimeSize = ({ attachment, media }: PreparedAttachment): number | undefined =>
  isCanonicalInboundMediaSource(attachment.url) && attachment.mimeType === "video/quicktime"
    ? media?.sizeBytes
    : undefined;

export type VideoTile = {
  /** Undefined while the address of the video is asked for. */
  readonly key: string | undefined;
};

/**
 * Whether a video shows as a tile with its first picture. The tile of a message that was just sent
 * keeps its key, and so its picture, while the gateway takes the file over.
 */
export function createVideoTiles(): {
  project(input: {
    readonly model: PreparedAttachment;
    readonly options: ImageRenderOptions;
    readonly presentation: AttachmentPresentation | undefined;
    readonly gallery: boolean | undefined;
    readonly ready: boolean;
  }): VideoTile | undefined;
  /** The tile shows its picture, or lost it. */
  posterChanged(loaded: boolean): void;
} {
  type Input = Parameters<ReturnType<typeof createVideoTiles>["project"]>[0];
  let poster: { scope: string; key: string; savedUrl?: string } | undefined;
  let shown: { input: Input; scope: string; key: string } | undefined;
  let previousIdentity: string | undefined;

  const videoScope = ({ model: { attachment }, options, gallery }: Input) =>
    attachmentScope(options, options.messageSendId, attachment.label, attachment.mimeType, gallery);
  const previewKey = (input: Input): string | undefined => {
    const { model, options, presentation, gallery, ready } = input;
    const { attachment, resolved, media, safeAttachmentUrl: src } = model;
    if (presentation !== "preview" || attachment.kind !== "video" || !ready) {
      poster = undefined;
      return undefined;
    }
    const scope = videoScope(input);
    if (poster?.scope === scope && options.mediaReadAllowed !== false) {
      if (options.localSubmission && !poster.savedUrl && src?.startsWith("data:video/")) {
        return poster.key;
      }
      if (
        isCanonicalInboundMediaSource(attachment.url) &&
        (!poster.savedUrl || poster.savedUrl === attachment.url) &&
        (resolved?.status === "checking" || (src && quickTimeSize(model)))
      ) {
        poster.savedUrl = attachment.url;
        return poster.key;
      }
    }
    const key =
      src &&
      model.openAttachmentSidebar &&
      (gallery || media?.playback === "native" || quickTimeSize(model))
        ? JSON.stringify([scope, attachment.url, attachment.artifactId, src, quickTimeSize(model)])
        : undefined;
    if (poster?.key !== key) {
      poster = undefined;
    }
    return key;
  };

  return {
    project(input) {
      const { model, options, presentation, gallery } = input;
      const { attachment } = model;
      const key = previewKey(input);
      shown = key ? { input, scope: videoScope(input), key } : undefined;
      const lastIdentity = previousIdentity;
      previousIdentity = undefined;
      if (
        !key &&
        (presentation !== "preview" ||
          attachment.kind !== "video" ||
          options.mediaReadAllowed === false ||
          model.resolved?.status !== "checking" ||
          !model.openAttachmentSidebar)
      ) {
        return undefined;
      }
      const identity = attachmentScope(options, attachment.label, attachment.mimeType, gallery);
      const { playback } = attachment;
      if (
        key ||
        gallery ||
        playback === "native" ||
        (playback === undefined &&
          lastIdentity === identity &&
          isCanonicalInboundMediaSource(attachment.url))
      ) {
        previousIdentity = identity;
        return { key };
      }
      return undefined;
    },
    posterChanged(loaded) {
      if (!loaded || !shown) {
        poster = undefined;
        return;
      }
      const { options, model } = shown.input;
      const { attachment } = model;
      if (
        options.localSubmission &&
        options.messageSendId &&
        attachment.url.startsWith("blob:") &&
        attachment.mimeType === "video/quicktime"
      ) {
        poster = { scope: shown.scope, key: shown.key };
      }
    },
  };
}
