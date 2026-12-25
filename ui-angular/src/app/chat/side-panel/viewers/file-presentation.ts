import { computed, signal, untracked, type Signal } from "@angular/core";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { isSvgImageMediaPath } from "@ui/lib/media-file-extension.ts";
import type {
  FileReadingMode,
  MobileFileFindCloseReason,
} from "@ui/pages/chat/components/chat-file-reader-controls.ts";
import type {
  ChatDetailPanelContent,
  FileReaderViewRequest,
  FileSidebarContent,
  FileSidebarNavigation,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import type { FileHtmlPreview } from "../../media/previews";
import { afterRender } from "./after-render";
import { computeFileMatches, loadFileWrapPreference, saveFileWrapPreference } from "./file-search";

export type { FileReadingMode, MobileFileFindCloseReason };

type NamedFile = Pick<FileSidebarContent, "name" | "mimeType">;

export const isMarkdownFile = (file: NamedFile): boolean =>
  /\.(?:md|markdown|mkd)$/i.test(file.name) || file.mimeType === "text/markdown";

export const isSvgFile = (file: NamedFile): boolean =>
  isSvgImageMediaPath(file.name, file.mimeType);

export type FileSearch = {
  readonly open: Signal<boolean>;
  readonly query: Signal<string>;
  /** 1-based lines. */
  readonly matches: Signal<readonly number[]>;
  /** The position in `matches`, from 0. */
  readonly currentIndex: Signal<number>;
  toggle(): void;
  close(reason: MobileFileFindCloseReason): void;
  setQuery(query: string): void;
  move(offset: 1 | -1): void;
  /** Escape closes; Enter in the input goes to the next match, Shift+Enter to the previous one. */
  keydown(event: KeyboardEvent): void;
};

export type FilePresentation = {
  readonly readingMode: Signal<FileReadingMode>;
  readonly wrap: Signal<boolean>;
  /** The menu with the installed editors. */
  readonly editorMenuOpen: Signal<boolean>;
  readonly search: FileSearch;
  setReadingMode(mode: FileReadingMode): void;
  toggleWrap(): void;
  setEditorMenuOpen(open: boolean): void;
  /** Another file is shown. */
  reset(content: ChatDetailPanelContent | null, navigation: FileSidebarNavigation | null): void;
  /** The same file is opened at a line, which a rendered preview cannot show. */
  showSourceForLine(): void;
  /** Editing uses the plain source; `endEdit` restores what was shown before. */
  beginEdit(): void;
  startEditing(): void;
  endEdit(): void;
  showRequested(request: FileReaderViewRequest): void;
};

export type FilePresentationHost = {
  content: () => ChatDetailPanelContent | null;
  /** The phone reader. */
  mobile: () => boolean;
  /** The text on screen, with unsaved edits. */
  text: () => string;
  editing: () => boolean;
  htmlPreview: FileHtmlPreview;
  scrollToLine: (line: number) => void;
  /** Gets the focus when the search opens. */
  searchInput?: () => HTMLElement | null | undefined;
  /** Gets the focus back when the search closes. */
  searchToggle?: () => HTMLElement | null | undefined;
};

/** How one file is read: preview or source, wrap, and search in the file. */
export function createFilePresentation(
  host: FilePresentationHost,
  options?: AdapterOptions,
): FilePresentation {
  const injector = adapterInjector(createFilePresentation, options);
  const { htmlPreview } = host;
  const readingMode = signal<FileReadingMode>("highlighted");
  const wrap = signal(untracked(host.mobile) && loadFileWrapPreference());
  const editorMenuOpen = signal(false);
  const searchOpen = signal(false);
  const query = signal("");
  const matchIndex = signal(0);
  let beforeEdit: { mode: FileReadingMode; wrap: boolean | null; html: boolean } | null = null;
  let beforeSearch: { mode: FileReadingMode; html: boolean } | null = null;

  const matches = computed<readonly number[]>(() =>
    host.content()?.kind === "file" && query() ? computeFileMatches(host.text(), query()) : [],
  );
  const currentIndex = computed(() => {
    const count = matches().length;
    return count ? Math.min(matchIndex(), count - 1) : 0;
  });
  const scrollToMatch = () => {
    const line = untracked(matches)[untracked(matchIndex)];
    if (line !== undefined) {
      host.scrollToLine(line);
    }
  };
  const showHtmlPreviewAgain = (wasShown: boolean) => {
    if (wasShown && !untracked(htmlPreview.showing)) {
      htmlPreview.showPreview();
    }
  };
  const clearSearch = () => {
    searchOpen.set(false);
    query.set("");
    matchIndex.set(0);
  };

  const close = (reason: MobileFileFindCloseReason) => {
    if (!untracked(searchOpen)) {
      return;
    }
    clearSearch();
    if (beforeSearch) {
      readingMode.set(beforeSearch.mode);
      showHtmlPreviewAgain(beforeSearch.html);
      beforeSearch = null;
    }
    if (reason !== "outside") {
      void afterRender(injector).then(() => {
        if (!untracked(searchOpen)) {
          host.searchToggle?.()?.focus({ preventScroll: true });
        }
      });
    }
  };

  const move = (offset: number) => {
    const count = untracked(matches).length;
    if (count) {
      matchIndex.update((index) => (index + offset + count) % count);
      scrollToMatch();
    }
  };

  const setReadingMode = (mode: FileReadingMode) => {
    if (untracked(host.editing)) {
      return;
    }
    if (mode === "preview") {
      close("outside");
    }
    readingMode.set(mode);
  };

  return {
    readingMode: readingMode.asReadonly(),
    wrap: wrap.asReadonly(),
    editorMenuOpen: editorMenuOpen.asReadonly(),
    search: {
      open: searchOpen.asReadonly(),
      query: query.asReadonly(),
      matches,
      currentIndex,
      close,
      toggle() {
        if (untracked(searchOpen)) {
          close("close");
          return;
        }
        beforeSearch = { mode: untracked(readingMode), html: untracked(htmlPreview.showing) };
        htmlPreview.showSource();
        if (beforeSearch.mode === "preview") {
          readingMode.set("highlighted");
        }
        searchOpen.set(true);
        editorMenuOpen.set(false);
        void afterRender(injector).then(() => {
          if (untracked(searchOpen)) {
            host.searchInput?.()?.focus();
          }
        });
      },
      setQuery(value) {
        query.set(value);
        matchIndex.set(0);
        scrollToMatch();
      },
      move,
      keydown(event) {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close("escape");
        } else if (
          event.key === "Enter" &&
          event.target instanceof HTMLInputElement &&
          !isComposingKeyboardEvent(event)
        ) {
          event.preventDefault();
          move(event.shiftKey ? -1 : 1);
        }
      },
    },
    setReadingMode,
    toggleWrap() {
      wrap.update((value) => !value);
      if (untracked(host.mobile)) {
        saveFileWrapPreference(untracked(wrap));
      }
    },
    setEditorMenuOpen: (open) => editorMenuOpen.set(open),
    reset(content, navigation) {
      clearSearch();
      beforeEdit = null;
      beforeSearch = null;
      editorMenuOpen.set(false);
      const file = content?.kind === "file" ? content : null;
      const mobile = untracked(host.mobile);
      wrap.set(
        mobile
          ? loadFileWrapPreference()
          : file !== null &&
              !untracked(htmlPreview.file) &&
              !isMarkdownFile(file) &&
              !isSvgFile(file),
      );
      const opensAtLine = navigation?.line != null || file?.line != null;
      readingMode.set(
        file && !opensAtLine && (isMarkdownFile(file) || (!mobile && isSvgFile(file)))
          ? "preview"
          : "highlighted",
      );
    },
    showSourceForLine() {
      if (untracked(readingMode) === "preview") {
        readingMode.set("highlighted");
      }
    },
    beginEdit() {
      const mobile = untracked(host.mobile);
      beforeEdit = {
        mode: untracked(readingMode),
        wrap: mobile ? null : untracked(wrap),
        html: untracked(htmlPreview.showing),
      };
      if (!mobile) {
        wrap.set(false);
      }
      readingMode.set(mobile ? "highlighted" : "plain");
    },
    startEditing() {
      clearSearch();
      editorMenuOpen.set(false);
    },
    endEdit() {
      if (beforeEdit) {
        readingMode.set(beforeEdit.mode);
        if (beforeEdit.wrap !== null) {
          wrap.set(beforeEdit.wrap);
        }
        showHtmlPreviewAgain(beforeEdit.html);
        beforeEdit = null;
      }
      if (untracked(readingMode) === "preview" || untracked(htmlPreview.showing)) {
        clearSearch();
        beforeSearch = null;
      }
    },
    showRequested(request) {
      if (request.view === "edit") {
        return;
      }
      if (request.view !== "reading") {
        close("outside");
        setReadingMode(request.view);
        htmlPreview.showSource();
      } else if (untracked(htmlPreview.file)) {
        close("outside");
        htmlPreview.showPreview();
      } else if (isMarkdownFile(request.file)) {
        setReadingMode("preview");
      }
    },
  };
}
