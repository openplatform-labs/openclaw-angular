import { computed, linkedSignal, untracked, type Signal } from "@angular/core";
import type { EmbedSandboxMode } from "@ui/lib/chat/canvas-embed-policy.ts";
import { readFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import type {
  AttachmentSidebarRuntime,
  FileSidebarContent,
  FileSidebarNavigation,
  SidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { HtmlPreviewSource } from "./html-preview";
import { isHtmlDocument } from "./preview-kind";

export type FileHtmlPreview = {
  /** The open file when it is an HTML document, else null. */
  readonly file: Signal<FileSidebarContent | null>;
  readonly showing: Signal<boolean>;
  /** The source is shown instead of the preview. */
  readonly source: Signal<boolean>;
  showSource(): void;
  /** Previews the current text, including unsaved edits. */
  showPreview(): void;
  toggle(): void;
  /** Edits were discarded; `text` is the file again. */
  discard(text: string): void;
  /** What to preview, or null until the preview was shown once. Keep it alive behind the source. */
  presentation(options: {
    runtime: AttachmentSidebarRuntime;
    mode: EmbedSandboxMode;
  }): HtmlPreviewSource | null;
};

/**
 * Preview or source of one HTML file. A file opened at a line starts in source. Selecting another
 * file or line starts over; typing does not change the preview until it is shown again.
 */
export function createFileHtmlPreview(
  content: () => SidebarContent | null,
  navigation: () => FileSidebarNavigation | null,
  text: () => string,
): FileHtmlPreview {
  const file = computed(() => {
    const current = content();
    return current?.kind === "file" && isHtmlDocument(current.mimeType ?? "", current.name)
      ? current
      : null;
  });
  const lineNavigation = computed(() => {
    const request = navigation();
    return request?.line != null ? request : null;
  });
  const selection = computed(() => {
    const current = file();
    return { current, opensSource: lineNavigation() !== null || current?.line != null };
  });
  const source = linkedSignal(() => selection().opensSource);
  const preview = linkedSignal<string | null>(() => {
    const { current, opensSource } = selection();
    return current && !opensSource
      ? untracked(() => readFileDraft(current)?.content ?? current.content)
      : null;
  });
  const showPreview = () => {
    preview.set(untracked(text));
    source.set(false);
  };

  return {
    file,
    showing: computed(() => file() !== null && !source()),
    source: source.asReadonly(),
    showSource: () => source.set(true),
    showPreview,
    toggle() {
      if (untracked(source)) {
        showPreview();
      } else {
        source.set(true);
      }
    },
    discard(nextText) {
      if (untracked(preview) !== null) {
        preview.set(nextText);
      }
    },
    presentation({ runtime, mode }) {
      const current = file();
      const html = preview();
      return current === null || html === null
        ? null
        : {
            html,
            sourceIdentity:
              current.draftKey ??
              [
                runtime.sessionKey ?? "",
                runtime.agentId ?? "",
                current.root ?? "",
                current.artifactId ?? current.path,
              ].join("\0"),
            title: current.name,
            embedSandboxMode: mode,
            sessionFileSource: current.sessionFileSource,
          };
    },
  };
}
