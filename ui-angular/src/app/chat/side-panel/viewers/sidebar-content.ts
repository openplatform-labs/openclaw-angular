import { formatFencedCodeBlock } from "@openclaw-src/shared/markdown-code.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import {
  markdownFileLinkFromEvent,
  markdownFileLinkFromKeyboardEvent,
  type MarkdownFileLinkTarget,
} from "@ui/components/markdown-file-links.ts";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import {
  markdownSessionLinkFromEvent,
  markdownSessionLinkFromKeyboardEvent,
  type SessionLinkTarget,
} from "@ui/components/markdown-session-links.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { selectAssetPreview } from "@ui/lib/asset-preview.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { openInlineChatImage } from "@ui/pages/chat/components/chat-image-lightbox.ts";
import type {
  AttachmentSidebarContent,
  AttachmentSidebarRuntime,
  ChatDetailPanelContent,
  FilePreviewSource,
  FileReaderDownload,
  FileSidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { handleMarkdownCodeBlockClick } from "../../../shared/content/markdown-code-blocks";
import { isMarkdownFile, isSvgFile } from "./file-presentation";

registerEnglishCatalog(registerChatMediaEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);

/** The source of the shown content as one literal code block, or null when it has none. */
export function buildRawContent(
  content: ChatDetailPanelContent | null | undefined,
): ChatDetailPanelContent | null {
  if (!content) {
    return null;
  }
  const isText = content.kind === "markdown" || content.kind === "file";
  const rawText = content.rawText ?? (isText ? content.content : "");
  if (!isText && !rawText.trim()) {
    return null;
  }
  const language = content.kind === "file" ? content.language : isText ? undefined : "json";
  return {
    kind: "markdown",
    content: formatFencedCodeBlock(rawText, language),
    rawText,
    ...(isText
      ? {
          fileLinkSessionKey:
            content.kind === "file"
              ? content.sessionFileSource?.sessionKey
              : content.fileLinkSessionKey,
        }
      : {}),
  };
}

export function sidebarTitle(
  content: ChatDetailPanelContent | null,
  showingRawText: boolean,
): string {
  switch (content?.kind) {
    case "mcp-app":
    case "mcp-app-preview":
      return content.title;
    case "canvas":
      return content.title?.trim() || t("chat.detailPanel.renderPreview");
    case "image":
      return content.title.trim() || t("chat.detailPanel.imagePreview");
    case "attachment":
      return content.title.trim() || t("chat.detailPanel.file");
    case "file":
      return content.name.trim() || t("chat.detailPanel.file");
    case "session-diff":
      return t("chat.sessionDiff.title");
    case "markdown":
      return (
        content.fileDownload?.name ??
        t(showingRawText ? "chat.detailPanel.viewSource" : "chat.detailPanel.markdownPreview")
      );
    default:
      return t("chat.detailPanel.toolDetails");
  }
}

type ContentOf<K extends ChatDetailPanelContent["kind"]> = Extract<
  ChatDetailPanelContent,
  { kind: K }
>;

/** Which view shows the content. */
export type SidebarView =
  | { readonly kind: "empty" }
  | { readonly kind: "mcp-app-preview"; readonly content: ContentOf<"mcp-app-preview"> }
  | { readonly kind: "mcp-app"; readonly content: ContentOf<"mcp-app"> }
  /** An image view and the source of the same file. Show the one that the reading mode asks for. */
  | { readonly kind: "svg-file"; readonly content: FileSidebarContent }
  | { readonly kind: "file"; readonly content: FileSidebarContent }
  | { readonly kind: "session-diff"; readonly content: ContentOf<"session-diff"> }
  /** The desktop image view with the file commands. */
  | {
      readonly kind: "image-file";
      readonly content: ContentOf<"image">;
      readonly file: FilePreviewSource;
    }
  /** No preview: the name and a download. */
  | { readonly kind: "file-fallback"; readonly file: FilePreviewSource }
  | { readonly kind: "canvas"; readonly content: ContentOf<"canvas"> }
  | { readonly kind: "image"; readonly content: ContentOf<"image"> }
  | { readonly kind: "attachment"; readonly content: AttachmentSidebarContent }
  | { readonly kind: "markdown"; readonly content: ContentOf<"markdown"> };

const hasNoPreview = (content: AttachmentSidebarContent): boolean =>
  !content.src &&
  !content.resolveSource &&
  (content.download !== undefined ||
    (content.attachmentKind !== "audio" && !selectAssetPreview(content, "file-download")));

export function selectSidebarView(
  content: ChatDetailPanelContent | null,
  presentation: { mobile: boolean; canOpenImages: boolean },
): SidebarView {
  if (!content) {
    return { kind: "empty" };
  }
  const desktop = !presentation.mobile;
  switch (content.kind) {
    case "mcp-app-preview":
      return { kind: "mcp-app-preview", content };
    case "mcp-app":
      return { kind: "mcp-app", content };
    case "file":
      return { kind: desktop && isSvgFile(content) ? "svg-file" : "file", content };
    case "session-diff":
      return { kind: "session-diff", content };
    case "image":
      return desktop && content.file && presentation.canOpenImages
        ? { kind: "image-file", content, file: content.file }
        : { kind: "image", content };
    case "canvas":
      return { kind: "canvas", content };
    case "markdown":
      return desktop && content.file
        ? { kind: "file-fallback", file: content.file }
        : { kind: "markdown", content };
    case "attachment":
      return desktop && content.file && hasNoPreview(content)
        ? { kind: "file-fallback", file: content.file }
        : { kind: "attachment", content };
  }
}

/** Rendering a markdown file as a document. Images on other hosts are not loaded. */
export function fileMarkdownOptions(
  file: FileSidebarContent,
  canOpenImages: boolean,
): MarkdownRenderOptions | null {
  return isMarkdownFile(file)
    ? {
        mode: "document",
        remoteImages: false,
        codeBlockInteraction: "interactive",
        fileLinks: true,
        documentFileLinks: Boolean(file.sessionFileSource && file.path),
        sessionLinks: true,
        interactiveImages: canOpenImages,
      }
    : null;
}

/** Rendering a message or a tool result in the side panel. */
export const sidebarMarkdownOptions = (canOpenImages: boolean): MarkdownRenderOptions => ({
  codeBlockInteraction: "interactive",
  fileLinks: true,
  interactiveImages: canOpenImages,
  sessionLinks: true,
});

/** The session, and for a file the message, that file links in the content belong to. */
export function sidebarLinkOwner(content: ChatDetailPanelContent | null): {
  sessionKey: string | undefined;
  entryId: string | undefined;
} {
  const source = content?.kind === "file" ? content.sessionFileSource : undefined;
  return {
    sessionKey: content?.kind === "markdown" ? content.fileLinkSessionKey : source?.sessionKey,
    entryId: source?.messageEntryId,
  };
}

export type SidebarDownload = {
  /** A download that ends under another key is not saved. */
  readonly scopeKey: string;
  readonly download: (signal: AbortSignal) => Promise<FileReaderDownload | null>;
};

/** The original of the shown content, or null when only its text is known. */
export function sidebarDownload(
  content: ChatDetailPanelContent | null,
  runtime: AttachmentSidebarRuntime,
): SidebarDownload | null {
  if (content?.kind === "file") {
    const { download, sessionFileSource: source, artifactId, path } = content;
    return download
      ? {
          scopeKey: [
            source?.sessionKey ?? runtime.sessionKey,
            artifactId ?? path,
            source?.messageEntryId,
            runtime.connectionEpoch,
          ].join("\0"),
          download,
        }
      : null;
  }
  if (content?.kind === "markdown" && content.fileDownload) {
    const { path, download } = content.fileDownload;
    return {
      scopeKey: [content.fileLinkSessionKey, path, runtime.connectionEpoch].join("\0"),
      download,
    };
  }
  if (content?.kind === "attachment" && content.file) {
    const { path, download } = content.file;
    return { scopeKey: content.sourceIdentity ?? path, download };
  }
  if ((content?.kind === "image" || content?.kind === "markdown") && content.file) {
    const { path, artifactId, download } = content.file;
    return { scopeKey: artifactId ?? path, download };
  }
  return null;
}

export type SidebarNavigation = {
  basePath: string;
  onOpenImage?: ((item: ImageLightboxItem) => void) | null;
  onOpenSessionLink?: ((target: SessionLinkTarget) => void) | null;
  onOpenWorkspaceFile?: ((target: MarkdownFileLinkTarget) => void) | null;
};

/** Images, code block buttons, file links and session links inside rendered markdown. */
export function handleSidebarClick(event: MouseEvent, navigation: SidebarNavigation): void {
  if (openInlineChatImage(event, navigation.onOpenImage ?? undefined)) {
    return;
  }
  handleMarkdownCodeBlockClick(event);
  const file = markdownFileLinkFromEvent(event);
  if (file) {
    navigation.onOpenWorkspaceFile?.(file);
    return;
  }
  const session = markdownSessionLinkFromEvent(event, navigation.basePath);
  if (session && shouldHandleNavigationClick(event)) {
    event.preventDefault();
    navigation.onOpenSessionLink?.(session);
  }
}

export function handleSidebarKeydown(event: KeyboardEvent, navigation: SidebarNavigation): void {
  const file = markdownFileLinkFromKeyboardEvent(event);
  if (file) {
    navigation.onOpenWorkspaceFile?.(file);
    return;
  }
  const session = markdownSessionLinkFromKeyboardEvent(event, navigation.basePath);
  if (session) {
    navigation.onOpenSessionLink?.(session);
  }
}
