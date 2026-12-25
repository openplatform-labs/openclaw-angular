import { computed, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import { localEditorFilePath } from "@ui/app/native-editor-locality.runtime.ts";
import { nativeGatewaysCapability } from "@ui/app/native-gateways.runtime.ts";
import type { MarkdownFileLinkTarget } from "@ui/components/markdown-file-links.ts";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { openEditor, type EditorId } from "@ui/lib/editor-links.ts";
import type {
  ChatDetailPanelContent,
  FileReaderInteraction,
  FileReaderViewRequest,
  FileSidebarContent,
  FileSidebarNavigation,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { ChatDetailPanelProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";
import { storeSignal } from "../../../core/state/store-signal";
import {
  createFileCopy,
  createFileHtmlPreview,
  type FileCopy,
  type FileCopyAction,
  type FileHtmlPreview,
  type HtmlPreviewSource,
} from "../../media/previews";
import { afterRender } from "./after-render";
import { createFileEditSession, type FileEditSession } from "./file-edit-session";
import { createFilePresentation, type FilePresentation } from "./file-presentation";
import { createFileSessionAttachment, type FileSessionAttachment } from "./file-session-attachment";
import {
  buildRawContent,
  fileMarkdownOptions,
  handleSidebarClick,
  handleSidebarKeydown,
  selectSidebarView,
  sidebarDownload,
  sidebarLinkOwner,
  sidebarMarkdownOptions,
  sidebarTitle,
  type SidebarDownload,
  type SidebarView,
} from "./sidebar-content";

type RequiredProps = "content" | "attachmentRuntime";
/** What the view passes in. Every other field is optional and follows ChatDetailPanelProps. */
export type DetailPanelProps = Pick<ChatDetailPanelProps, RequiredProps> &
  Partial<Omit<ChatDetailPanelProps, RequiredProps | "registerPanelHost">>;

export type DetailPanelElements = {
  /** An empty element for the code editor, present whenever a file is shown. */
  editorHost: () => HTMLElement | null | undefined;
  searchInput?: () => HTMLElement | null | undefined;
  searchToggle?: () => HTMLElement | null | undefined;
};

export type DetailPanel = {
  /** What is on screen: the given content, or its source as text. */
  readonly content: Signal<ChatDetailPanelContent | null>;
  readonly view: Signal<SidebarView>;
  readonly title: Signal<string>;
  readonly showingRawText: Signal<boolean>;
  /** The content has a source that `showRawText` can show. */
  readonly canShowRawText: Signal<boolean>;
  /** Shown instead of the content. For an HTML file, show `edit.error` with its source only. */
  readonly error: Signal<Error | null>;
  readonly edit: FileEditSession;
  readonly presentation: FilePresentation;
  readonly copy: FileCopy;
  readonly htmlPreview: FileHtmlPreview;
  /** Input for `createHtmlPreview`. */
  readonly htmlSource: Signal<HtmlPreviewSource | null>;
  /** The rendered markdown of a file or of another document. */
  readonly markdown: Signal<{ content: string; options: MarkdownRenderOptions } | null>;
  /**
   * Bind it as `data-file-session-key` and `data-file-entry-id` around the content: `click` and
   * `keydown` read the owner of a file link there.
   */
  readonly linkOwner: Signal<{ sessionKey: string | undefined; entryId: string | undefined }>;
  /** Input for `createFileDownload`. Null when there is no original to download. */
  readonly download: Signal<SidebarDownload | null>;
  /** The path for a local editor, or null when the Gateway runs on another computer. */
  readonly editorPath: Signal<string | null>;
  readonly attachment: FileSessionAttachment;
  /**
   * Changes when running transfers of the panel must stop: other content, session, agent or
   * connection. Pass it as the scope of an attachment download.
   */
  readonly operationScope: Signal<object>;
  /** The reader used the shown file, so a preview tab stays open. Other contents are ignored. */
  interact(interaction: FileReaderInteraction): void;
  copyFile(action: FileCopyAction): void;
  /** Call it on pointerup and keyup in the rendered markdown of a file. */
  selectText(event: Event): void;
  openInEditor(editor: EditorId): void;
  toggleHtmlSource(): void;
  showRawText(): void;
  click(event: MouseEvent): void;
  keydown(event: KeyboardEvent): void;
};

/** The side panel's viewer: one selection at a time, with everything that belongs to it. */
export function createDetailPanel(
  props: () => DetailPanelProps,
  elements: DetailPanelElements,
  options?: AdapterOptions,
): DetailPanel {
  const injector = adapterInjector(createDetailPanel, options);
  const within = { injector };
  const destroyRef = injector.get(DestroyRef);
  const selected = signal<ChatDetailPanelContent | null>(null);
  const navigation = signal<FileSidebarNavigation | null>(null);
  const shown = signal<ChatDetailPanelContent | null>(null);
  const raw = signal<{ file: FileSidebarContent | null } | null>(null);
  const scrollRequest = signal<object>({});
  const mobile = computed(() => props().filePresentation === "mobile");

  const shownFile = computed(() => {
    const content = shown();
    return content?.kind === "file" ? content : null;
  });
  const targetLine = computed(() => navigation()?.line ?? shownFile()?.line ?? null);

  const interact = (interaction: FileReaderInteraction) => {
    const content = untracked(shown);
    if (content?.kind === "file" || content?.kind === "image" || content?.kind === "attachment") {
      untracked(props).onFileInteraction?.(content, interaction);
    }
  };

  const htmlPreview = createFileHtmlPreview(selected, navigation, () => edit.text());
  const presentation = createFilePresentation(
    {
      content: shown,
      mobile,
      text: () => edit.text(),
      editing: () => edit.editing(),
      htmlPreview,
      scrollToLine: (line) => edit.scrollToLine(line),
      searchInput: elements.searchInput,
      searchToggle: elements.searchToggle,
    },
    within,
  );
  const edit: FileEditSession = createFileEditSession(
    {
      content: shown,
      replaceContent: (content) => shown.set(content),
      mobile,
      presentation,
      htmlPreview,
      editorHost: elements.editorHost,
      targetLine,
      scrollRequest,
      onScrollPortRef: () => props().onScrollPortRef,
      interact,
    },
    within,
  );
  const copy = createFileCopy(shown, { injector, currentText: edit.text });
  const attachment = createFileSessionAttachment(props, within);

  const native = nativeGatewaysCapability();
  const nativeGateways = native && storeSignal(native, () => native.snapshot, { destroyRef });
  const editorPath = computed(() => {
    nativeGateways?.();
    const file = shownFile();
    return file && localEditorFilePath(file, props().execNode);
  });

  const select = (
    content: ChatDetailPanelContent | null,
    nextNavigation: FileSidebarNavigation | null,
  ) => {
    const contentChanged = content !== selected();
    const navigationChanged = nextNavigation !== navigation();
    if (!contentChanged && !navigationChanged) {
      return;
    }
    selected.set(content);
    navigation.set(nextNavigation);
    if (contentChanged) {
      shown.set(content);
      raw.set(null);
      presentation.reset(content, nextNavigation);
      copy.reset();
      edit.select(content);
    } else {
      const rawView = raw();
      if (nextNavigation?.line != null) {
        presentation.showSourceForLine();
      }
      if (nextNavigation && content?.kind === "file" && rawView) {
        shown.set(rawView.file ?? content);
        raw.set(null);
      }
    }
    if (contentChanged || nextNavigation?.line != null) {
      scrollRequest.set({});
    }
  };
  effect(() => {
    const { content, fileNavigation = null } = props();
    untracked(() => select(content, fileNavigation));
  }, within);

  const draftFacts = computed(
    () => ({
      listener: props().onFileDraftChange ?? null,
      file: shownFile(),
      dirty: edit.dirty(),
      editing: edit.editing(),
      saving: edit.saving(),
      version: edit.version(),
    }),
    { equal: sameScope },
  );
  effect(() => {
    const { listener, file, version, ...state } = draftFacts();
    const isCurrent = () =>
      !destroyRef.destroyed && untracked(shownFile) === file && untracked(edit.version) === version;
    untracked(() =>
      listener?.(
        file && {
          file,
          ...state,
          save: async () => isCurrent() && (await edit.save()) && isCurrent(),
          discard: () => {
            if (!isCurrent() || untracked(edit.saving)) {
              return false;
            }
            edit.discard();
            return !untracked(edit.dirty);
          },
        },
      ),
    );
  }, within);
  destroyRef.onDestroy(() => untracked(draftFacts).listener?.(null));

  /** One request is answered once, and only for the file, session and connection it was made for. */
  const requestScope = computed(
    () => {
      const { content, fileNavigation, attachmentRuntime: runtime } = props();
      return {
        content,
        request: fileNavigation?.view,
        session: runtime.sessionKey,
        agent: runtime.agentId,
        epoch: runtime.connectionEpoch,
        policy: runtime.policyKey,
      };
    },
    { equal: sameScope },
  );
  let handledRequest: FileReaderViewRequest | undefined;
  effect(() => {
    const scope = requestScope();
    const { request } = scope;
    if (!request || request === handledRequest) {
      return;
    }
    handledRequest = request;
    const isCurrent = () =>
      !destroyRef.destroyed &&
      untracked(requestScope) === scope &&
      scope.content === request.file &&
      untracked(shown) === request.file;
    void afterRender(injector).then(() => {
      if (!isCurrent() || untracked(edit.error)) {
        return;
      }
      if (request.view === "edit") {
        void edit.edit(isCurrent);
      } else if (!untracked(edit.editing)) {
        presentation.showRequested(request);
      }
    });
  }, within);

  const links = () => {
    const current = untracked(props);
    return {
      basePath: current.basePath ?? "",
      onOpenImage: current.onOpenImage,
      onOpenSessionLink: current.onOpenSessionLink,
      onOpenWorkspaceFile: (target: MarkdownFileLinkTarget) => {
        if (!target.documentRelative) {
          current.onOpenWorkspaceFile?.(target);
          return;
        }
        // A relative link in a document is resolved next to that document.
        const file = untracked(shownFile);
        if (file?.sessionFileSource) {
          current.onOpenWorkspaceFile?.({ ...target, relativeTo: file });
        }
      },
    };
  };
  const copyFile = (action: FileCopyAction) => {
    interact("copy");
    copy.copy(action);
  };
  const canOpenImages = computed(() => props().onOpenImage != null);

  return {
    content: shown.asReadonly(),
    view: computed(() =>
      selectSidebarView(shown(), { mobile: mobile(), canOpenImages: canOpenImages() }),
    ),
    title: computed(() => sidebarTitle(shown(), raw() !== null)),
    showingRawText: computed(() => raw() !== null),
    canShowRawText: computed(() => {
      const content = shown();
      return (
        raw() === null &&
        (content?.kind === "file" ||
          content?.kind === "markdown" ||
          Boolean(content?.rawText?.trim()))
      );
    }),
    error: computed(() => (htmlPreview.file() ? null : edit.error())),
    edit,
    presentation,
    copy,
    htmlPreview,
    htmlSource: computed(() =>
      htmlPreview.presentation({
        runtime: props().attachmentRuntime,
        mode: props().embedSandboxMode ?? "scripts",
      }),
    ),
    markdown: computed(() => {
      const content = shown();
      if (content?.kind === "file") {
        const markdownOptions = fileMarkdownOptions(content, canOpenImages());
        return markdownOptions && { content: edit.text(), options: markdownOptions };
      }
      return content?.kind === "markdown"
        ? { content: content.content, options: sidebarMarkdownOptions(canOpenImages()) }
        : null;
    }),
    linkOwner: computed(() => sidebarLinkOwner(shown())),
    download: computed(() => {
      const content = shown();
      const target = sidebarDownload(content, props().attachmentRuntime);
      return target && content?.kind === "image"
        ? {
            ...target,
            download: (signal) => {
              interact("selection");
              return target.download(signal);
            },
          }
        : target;
    }),
    editorPath,
    attachment,
    operationScope: computed(
      () => {
        const { content, attachmentRuntime: runtime } = props();
        return {
          content,
          epoch: runtime.connectionEpoch,
          session: runtime.sessionKey,
          agent: runtime.agentId,
        };
      },
      { equal: sameScope },
    ),
    interact,
    copyFile,
    selectText(event) {
      const selection = document.getSelection();
      if (
        selection &&
        !selection.isCollapsed &&
        event.currentTarget instanceof Element &&
        event.currentTarget.contains(selection.anchorNode)
      ) {
        interact("selection");
      }
    },
    openInEditor(editor) {
      const path = untracked(editorPath);
      if (path) {
        presentation.setEditorMenuOpen(false);
        openEditor(editor, path, untracked(targetLine));
      }
    },
    toggleHtmlSource() {
      const wasShowing = untracked(htmlPreview.showing);
      presentation.search.close("outside");
      // Closing the search can show the preview again, which is what this command asked for.
      if (untracked(htmlPreview.showing) === wasShowing) {
        htmlPreview.toggle();
      }
    },
    showRawText() {
      if (untracked(htmlPreview.file)) {
        htmlPreview.showSource();
        return;
      }
      const content = untracked(shown);
      const rawContent = buildRawContent(content);
      if (rawContent) {
        raw.set({ file: content?.kind === "file" ? content : null });
        edit.closeEditor();
        shown.set(rawContent);
      }
    },
    click(event) {
      if (
        event.target instanceof Element &&
        event.target.closest("a[href], a[data-file-path], a[data-session-key], [data-session-href]")
      ) {
        interact("link");
      }
      handleSidebarClick(event, links());
    },
    keydown(event) {
      const target = event.target instanceof Element ? event.target : null;
      if (
        (event.key === "Enter" || event.key === " ") &&
        target?.closest("a[data-file-path], a[data-session-key], [data-session-href]")
      ) {
        interact("link");
      }
      if (
        event.key.toLowerCase() === "c" &&
        event.shiftKey &&
        (event.metaKey || event.ctrlKey) &&
        untracked(shownFile) &&
        !target?.closest('input, textarea, [contenteditable="true"]')
      ) {
        event.preventDefault();
        event.stopPropagation();
        copyFile("contents");
        return;
      }
      handleSidebarKeydown(event, links());
    },
  };
}
