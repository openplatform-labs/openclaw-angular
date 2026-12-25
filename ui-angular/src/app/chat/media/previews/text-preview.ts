import { computed, linkedSignal, signal, untracked, type Signal } from "@angular/core";
import { isHeaderlessCsvMime } from "@openclaw/media-core/mime";
import {
  markdownFileLinkFromEvent,
  markdownFileLinkFromKeyboardEvent,
  type MarkdownFileLinkTarget,
} from "@ui/components/markdown-file-links.ts";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import type { EmbedSandboxMode } from "@ui/lib/chat/canvas-embed-policy.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { detectTextDirection } from "@ui/lib/text-direction.ts";
import { readAttachmentText } from "@ui/pages/chat/components/chat-attachment-text-reader.ts";
import type { AdapterOptions } from "../../../core/adapters/owner-context";
import { parseCsvRows } from "./csv-rows";
import type { HtmlPreviewSource } from "./html-preview";
import { textPreviewKind, type TextPreviewKind } from "./preview-kind";
import { createScopedRead } from "./scoped-read";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMediaEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);

export type TextPreviewSource = {
  /** Empty until the address is known. */
  src: string;
  /** Names the file apart from its ticket, so that a renewed `src` keeps the shown text. */
  sourceIdentity: string;
  label: string;
  mimeType: string;
  sizeBytes?: number;
  /** Shows the literal text, whatever the type is. */
  plainText?: boolean;
  embedSandboxMode: EmbedSandboxMode;
};

export type TextPreviewContent =
  /** Keep the HTML preview alive while `source` is on, and show `text` then. */
  | { readonly kind: "html"; readonly html: HtmlPreviewSource; readonly source: boolean }
  /** Render with toSanitizedMarkdownHtml(text, options) only. */
  | { readonly kind: "markdown"; readonly options: MarkdownRenderOptions }
  | { readonly kind: "csv"; readonly header: string[] | null; readonly rows: string[][] }
  | { readonly kind: "text" };

export type TextPreviewView =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string }
  | {
      readonly status: "ready";
      readonly text: string;
      readonly direction: "ltr" | "rtl";
      readonly content: TextPreviewContent;
    };

export type TextPreview = {
  readonly view: Signal<TextPreviewView>;
  /** The raw text can be shown instead of the preview. */
  readonly sourceToggle: Signal<{ pressed: boolean; label: string } | null>;
  toggleSource(): void;
  readonly canRetry: Signal<boolean>;
  retry(): void;
};

export function createTextPreview(
  source: () => TextPreviewSource,
  options: AdapterOptions & {
    /** Links to files next to the document can be looked up in Files. */
    canBrowseFiles?: () => boolean;
  } = {},
): TextPreview {
  const current = computed(source);
  const attempt = signal(0);
  const kind = computed((): TextPreviewKind | null => {
    const { plainText, mimeType, label } = current();
    return plainText ? null : textPreviewKind(mimeType, label);
  });
  const read = createScopedRead(
    {
      scope: () => {
        const { src, sourceIdentity, sizeBytes, plainText, mimeType, label } = current();
        return {
          sourceIdentity,
          src: sourceIdentity ? Boolean(src) : src,
          sizeBytes,
          plainText: Boolean(plainText),
          mimeType,
          label,
          attempt: attempt(),
        };
      },
      request: () => current().src || null,
      read: (src, _scope, signal) =>
        readAttachmentText(
          src,
          untracked(current).sizeBytes,
          signal,
          untracked(kind) === "html" ? "html" : "full",
        ),
    },
    options,
  );
  const showsSource = linkedSignal<string, boolean>({
    source: () => current().sourceIdentity,
    computation: () => false,
  });
  const text = computed(() => {
    const value = read();
    return value.status === "ready" ? value.value : null;
  });
  const csvRows = computed(() => {
    const content = text();
    return content !== null && kind() === "csv" ? parseCsvRows(content) : null;
  });
  const hasPreview = computed(() =>
    kind() === "csv" ? csvRows() !== null : text() !== null && kind() !== null,
  );

  const content = computed((): TextPreviewContent => {
    const html = text() ?? "";
    const { sourceIdentity, src, label, mimeType, embedSandboxMode } = current();
    if (kind() === "html") {
      return {
        kind: "html",
        html: { html, sourceIdentity: sourceIdentity || src, title: label, embedSandboxMode },
        source: showsSource(),
      };
    }
    if (showsSource()) {
      return { kind: "text" };
    }
    if (kind() === "markdown") {
      return {
        kind: "markdown",
        options: {
          mode: "document",
          remoteImages: false,
          codeBlockInteraction: "interactive",
          documentFileLinks: options.canBrowseFiles?.() ? "select" : false,
        },
      };
    }
    const rows = csvRows();
    if (!rows) {
      return { kind: "text" };
    }
    return isHeaderlessCsvMime(mimeType) || !rows[0]
      ? { kind: "csv", header: null, rows }
      : { kind: "csv", header: rows[0], rows: rows.slice(1) };
  });

  return {
    view: computed((): TextPreviewView => {
      const state = read();
      if (state.status === "loading") {
        return { status: "loading" };
      }
      if (state.status === "failed") {
        return {
          status: "failed",
          message: t(
            kind() === "html"
              ? "chat.attachments.htmlPreviewUnavailable"
              : "chat.attachments.textPreviewUnavailable",
          ),
        };
      }
      return {
        status: "ready",
        text: state.value,
        direction: detectTextDirection(state.value),
        content: content(),
      };
    }),
    sourceToggle: computed(() =>
      hasPreview()
        ? {
            pressed: showsSource(),
            label: showsSource()
              ? t("chat.workspaceFiles.preview")
              : kind() === "html"
                ? t("chat.detailPanel.viewSource")
                : t("chat.detailPanel.viewRawText"),
          }
        : null,
    ),
    toggleSource: () => showsSource.update((value) => !value),
    canRetry: computed(() => read().status === "failed"),
    retry: () => attempt.update((value) => value + 1),
  };
}

export type LinkedFileChoice = {
  /** The file that a link of the document names. Its real location is not known. */
  readonly path: Signal<string | null>;
  /**
   * Handles click and keydown on the rendered document. True when it asks: move the focus to the
   * browse action then.
   */
  select(event: MouseEvent | KeyboardEvent): boolean;
  cancel(): void;
  browse(): void;
};

/** Asks before Files opens for a relative link, instead of guessing which file it means. */
export function createLinkedFileChoice(browseFiles: () => (() => void) | null): LinkedFileChoice {
  const path = signal<string | null>(null);
  let link: HTMLElement | null = null;
  return {
    path: path.asReadonly(),
    select(event) {
      const target: MarkdownFileLinkTarget | null =
        event instanceof KeyboardEvent
          ? markdownFileLinkFromKeyboardEvent(event)
          : markdownFileLinkFromEvent(event);
      if (!target?.documentRelative || !untracked(browseFiles)) {
        return false;
      }
      event.preventDefault();
      event.stopPropagation();
      link =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("a[data-file-path]")
          : null;
      path.set(target.path);
      return true;
    },
    cancel() {
      path.set(null);
      link?.focus();
    },
    browse() {
      path.set(null);
      untracked(browseFiles)?.();
    },
  };
}
