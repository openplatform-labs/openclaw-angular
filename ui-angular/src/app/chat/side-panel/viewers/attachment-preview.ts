import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { selectAssetPreview } from "@ui/lib/asset-preview.ts";
import { isSvgImageMediaPath } from "@ui/lib/media-file-extension.ts";
import {
  isCrossOriginHttpSource,
  safeAttachmentHref,
  safeMediaAttachmentHref,
  safePlainTextAttachmentHref,
} from "@ui/pages/chat/components/chat-attachment-href.ts";
import type { ChatMediaPlaybackMode } from "@ui/pages/chat/components/chat-media-playback.ts";
import { releaseChatMediaResourceOwner } from "@ui/pages/chat/components/chat-message-media.ts";
import type {
  AttachmentSidebarContent,
  AttachmentSidebarRuntime,
  AttachmentSidebarState,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";
import { createWorkspaceAudio, type WorkspaceAudio } from "./workspace-audio";

export type AttachmentPreviewSource = {
  content: AttachmentSidebarContent;
  runtime: AttachmentSidebarRuntime;
};

export type AttachmentKind = NonNullable<AttachmentSidebarContent["attachmentKind"]>;

export type AttachmentPreviewModel = {
  readonly kind: AttachmentKind;
  /** Checked for this kind of attachment. Undefined when there is nothing safe to load. */
  readonly src: string | undefined;
  /** The address is still being resolved. */
  readonly pending: boolean;
  /** An image that may be shown. SVG files of other hosts are only offered for download. */
  readonly showsImage: boolean;
  /** CSS `aspect-ratio`, to keep the place of an image that is loading. */
  readonly ratio: string | undefined;
  readonly width: number | undefined;
  readonly height: number | undefined;
  readonly sizeBytes: number | undefined;
  readonly durationMs: number | undefined;
  readonly playback: ChatMediaPlaybackMode;
  readonly authToken: string | null;
  /** Identifies the bytes: file, session, agent and connection. */
  readonly sourceIdentity: string;
  readonly error: string | undefined;
  readonly retry: (() => void) | undefined;
};

/**
 * - `pdf` / `text`: `createPdfPreview` / `createTextPreview`
 * - `video` / `audio`: the media players
 * - `state`: an image, a pending address, or a failure with a retry
 * - `card`: the name with a download link
 */
export type AttachmentView = "pdf" | "text" | "video" | "audio" | "state" | "card";

export type AttachmentPreview = {
  readonly model: Signal<AttachmentPreviewModel>;
  readonly view: Signal<AttachmentView>;
  /** For the `audio` view. A workspace file has no lasting address: this one is kept fresh. */
  readonly audio: Signal<WorkspaceAudio>;
};

function attachmentKind(content: AttachmentSidebarContent, mimeType: string): AttachmentKind {
  for (const kind of ["video", "audio", "image"] as const) {
    if (content.attachmentKind === kind || mimeType.startsWith(`${kind}/`)) {
      return kind;
    }
  }
  return "document";
}

function isSvgAttachment(
  content: AttachmentSidebarContent,
  mimeType: string,
  src: string | undefined,
): boolean {
  if (mimeType && mimeType !== "application/octet-stream") {
    return mimeType === "image/svg+xml";
  }
  return [content.sourceIdentity, src, content.title].some((name) =>
    isSvgImageMediaPath(name ?? "", undefined),
  );
}

export function prepareAttachment(
  { content, runtime }: AttachmentPreviewSource,
  resolution: AttachmentSidebarState | undefined,
): AttachmentPreviewModel {
  const source = resolution ? (resolution.status === "ready" ? resolution : null) : content;
  const mimeType = content.mimeType?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  const kind = attachmentKind(content, mimeType);
  const checkHref = content.plainText
    ? safePlainTextAttachmentHref
    : kind === "audio" || kind === "video"
      ? safeMediaAttachmentHref
      : safeAttachmentHref;
  const src = checkHref(source?.src ?? "");
  const pending = resolution?.status === "pending";
  const isExternalSvg =
    isCrossOriginHttpSource(src ?? "") && isSvgAttachment(content, mimeType, src);
  const width = source?.width ?? content.width;
  const height = source?.height ?? content.height;
  return {
    kind,
    src,
    pending,
    showsImage: kind === "image" && (src !== undefined || pending) && !isExternalSvg,
    ratio: width && height ? `${width} / ${height}` : undefined,
    width,
    height,
    sizeBytes: source?.sizeBytes ?? content.sizeBytes,
    durationMs: source?.durationMs ?? content.durationMs,
    playback: source?.playback ?? content.playback ?? "native",
    authToken: source?.authToken ?? null,
    sourceIdentity: [
      runtime.connectionEpoch ?? "",
      runtime.agentId ?? "",
      runtime.sessionKey ?? "",
      content.sourceIdentity ?? src ?? "",
    ].join("\u0000"),
    error: resolution?.status === "error" ? resolution.reason : undefined,
    retry:
      resolution?.status === "error" || resolution?.status === "unavailable"
        ? resolution.onRetry
        : undefined,
  };
}

export function selectAttachmentView(
  content: AttachmentSidebarContent,
  { kind, src, pending, showsImage }: AttachmentPreviewModel,
): AttachmentView {
  const hasAddress = src !== undefined || pending;
  const preview =
    (hasAddress || content.file) && !isCrossOriginHttpSource(src ?? "")
      ? selectAssetPreview(content, hasAddress ? "attachment" : "file-download")
      : null;
  if (preview === "pdf" && kind === "document") {
    return "pdf";
  }
  if (preview === "text") {
    return "text";
  }
  if (kind === "video" && hasAddress) {
    return "video";
  }
  if (kind === "audio" && (src !== undefined || (!content.resolveSource && content.file))) {
    return "audio";
  }
  return src === undefined || showsImage ? "state" : "card";
}

const PENDING: AttachmentSidebarState = { status: "pending" };

/** Resolves the address of one attachment and says how to show it. */
export function createAttachmentPreview(
  source: () => AttachmentPreviewSource,
  options?: AdapterOptions,
): AttachmentPreview {
  const injector = adapterInjector(createAttachmentPreview, options);
  /** Shared media reads belong to this owner until another attachment is shown. */
  const owner = computed(
    () => {
      const { content } = source();
      return {
        resolveSource: content.resolveSource,
        identity: content.sourceIdentity ?? content.src,
      };
    },
    { equal: sameScope },
  );
  const media = computed(() => {
    owner();
    const revision = signal(0);
    return { revision, notify: () => revision.update((value) => value + 1) };
  });
  const resolved = signal<{ media: object; state: AttachmentSidebarState | undefined } | null>(
    null,
  );
  effect(
    (onCleanup) => {
      const { notify } = media();
      onCleanup(() => releaseChatMediaResourceOwner(notify));
    },
    { injector },
  );
  effect(
    () => {
      const current = media();
      current.revision();
      const { content, runtime } = source();
      const state = untracked(() => content.resolveSource?.(current.notify, runtime));
      resolved.set({ media: current, state });
    },
    { injector },
  );

  const model = computed(() => {
    const current = source();
    const answer = resolved();
    const resolution = !current.content.resolveSource
      ? undefined
      : answer?.media === media()
        ? answer.state
        : PENDING;
    return prepareAttachment(current, resolution);
  });
  const workspaceAudio = createWorkspaceAudio(
    () => {
      const { content } = source();
      return model().kind === "audio" && !content.src && !content.resolveSource
        ? (content.file ?? null)
        : null;
    },
    { injector },
  );
  return {
    model,
    view: computed(() => selectAttachmentView(source().content, model())),
    audio: computed((): WorkspaceAudio => {
      const renewed = workspaceAudio();
      const { src } = model();
      return renewed ?? (src ? { status: "ready", url: src } : { status: "unavailable" });
    }),
  };
}
