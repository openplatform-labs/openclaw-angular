import { computed, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import { toErrorObject } from "@openclaw/normalization-core";
import {
  isStaleChunkImportError,
  retryStaleChunkReloadWhenReachable,
  scheduleStaleChunkReload,
} from "@ui/app/stale-chunk-reload.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  captureFileEditorDraft,
  readFileDraft,
  setFileDraft,
} from "@ui/pages/chat/components/chat-file-drafts.ts";
import type {
  ChatDetailPanelContent,
  FileReaderInteraction,
  FileSidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import type { FileHtmlPreview } from "../../media/previews";
import { afterRender } from "./after-render";
import { FILE_EDITOR, type FileEditorHandle } from "./file-editor";
import type { FilePresentation } from "./file-presentation";

registerEnglishCatalog(registerFilePreviewEnglish);

export type FileSaveNotice = { kind: "conflict" } | { kind: "error"; message: string };

export type FileEditSession = {
  /** The text on screen, with unsaved edits. */
  readonly text: Signal<string>;
  /** The text as last read or saved. */
  readonly savedText: Signal<string>;
  readonly editing: Signal<boolean>;
  readonly dirty: Signal<boolean>;
  readonly saving: Signal<boolean>;
  /** Offer reload and overwrite for a conflict. */
  readonly notice: Signal<FileSaveNotice | null>;
  readonly loadingEditor: Signal<boolean>;
  /** The editor could not be loaded. */
  readonly error: Signal<Error | null>;
  /** Changes with each selection. Results of an older selection are dropped. */
  readonly version: Signal<number>;
  edit(isCurrent?: () => boolean): Promise<void>;
  /** Refused while a save is running. */
  discard(): void;
  /** True when the text on screen is saved. */
  save(): Promise<boolean>;
  /** Replaces the edits by the file as it is now. */
  reload(): void;
  /** Saves the edits over the file as it is now. */
  overwrite(): void;
  retryEditor(): void;
  scrollToLine(line: number): void;
  /** Shows `content`, with its retained draft if there is one. */
  select(content: ChatDetailPanelContent | null): void;
  /** Leaves the editor, for the raw text. */
  closeEditor(): void;
};

export type FileEditHost = {
  content: () => ChatDetailPanelContent | null;
  /** A save found that the file can no longer be edited. */
  replaceContent: (content: FileSidebarContent) => void;
  mobile: () => boolean;
  presentation: FilePresentation;
  htmlPreview: FileHtmlPreview;
  /** The empty element for the editor. It belongs to the editor while the file is open. */
  editorHost: () => HTMLElement | null | undefined;
  /** The line that a link or a search result points at. */
  targetLine: () => number | null;
  /** A new value scrolls to the target line. */
  scrollRequest: () => object;
  onScrollPortRef?: () => ((element: HTMLElement) => void | (() => void)) | undefined;
  interact: (interaction: FileReaderInteraction) => void;
};

/**
 * Editing one file: retained drafts, saving against the hash that was read, and the two ways out of
 * a conflict. Drafts outlive the panel, and block a reload of the document until they are resolved.
 */
export function createFileEditSession(
  host: FileEditHost,
  options?: AdapterOptions,
): FileEditSession {
  const injector = adapterInjector(createFileEditSession, options);
  const loadFileEditor = injector.get(FILE_EDITOR, null);
  const { presentation, htmlPreview } = host;
  const text = signal("");
  const savedText = signal("");
  const editing = signal(false);
  const dirty = signal(false);
  const saving = signal(false);
  const reloading = signal(false);
  const notice = signal<FileSaveNotice | null>(null);
  const error = signal<Error | null>(null);
  const version = signal(0);
  const editor = signal<FileEditorHandle | null>(null);
  let hash = "";
  let loading: { parent: HTMLElement; done: Promise<void> } | null = null;
  let editorParent: HTMLElement | null = null;
  let scrolledTo: object | null = null;
  let destroyed = false;

  const file = computed(() => {
    const content = host.content();
    return content?.kind === "file" ? content : null;
  });
  const wantsEditor = computed(
    () =>
      file() !== null &&
      !htmlPreview.showing() &&
      presentation.readingMode() !== "preview" &&
      error() === null,
  );
  const guard = () => {
    const admitted = untracked(version);
    return () => !destroyed && untracked(version) === admitted;
  };

  const removeEditor = () => {
    untracked(editor)?.destroy();
    editor.set(null);
    editorParent = null;
  };
  const closeEditor = () => {
    version.update((value) => value + 1);
    saving.set(false);
    reloading.set(false);
    loading = null;
    removeEditor();
  };

  const openEditor = async (
    content: FileSidebarContent,
    parent: HTMLElement,
    isCurrent: () => boolean,
  ) => {
    try {
      if (!loadFileEditor) {
        throw new Error("No code editor is provided (FILE_EDITOR)");
      }
      const createEditor = await loadFileEditor();
      if (!isCurrent()) {
        return;
      }
      const next = await createEditor({
        parent,
        content: untracked(text),
        name: content.name,
        language: content.language,
        editable: untracked(editing),
        wrap: untracked(presentation.wrap),
        highlight: untracked(presentation.readingMode) === "highlighted",
        scrollFades: untracked(host.mobile),
        isCurrent,
        onScrollPortRef: untracked(() => host.onScrollPortRef?.()),
        onSelectContent: () => host.interact("selection"),
        onSave: () => void save(),
      });
      if (!isCurrent()) {
        next.destroy();
        return;
      }
      next.setContent(untracked(text));
      next.onDocChanged((value) => {
        if (untracked(editor) !== next) {
          return;
        }
        text.set(value);
        const draft = captureFileEditorDraft(content, {
          editing: untracked(editing) && !untracked(reloading),
          content: value,
          dirty: !next.contentEquals(untracked(savedText)),
          expectedHash: hash,
        });
        if (draft) {
          dirty.set(draft.dirty);
          hash = draft.expectedHash;
          notice.update((shown) => (shown?.kind === "error" ? null : shown));
        }
      });
      editorParent = parent;
      editor.set(next);
    } catch (cause) {
      if (!isCurrent()) {
        return;
      }
      const failure = toErrorObject(cause, t("lazyView.errorTitle"));
      error.set(failure);
      if (isStaleChunkImportError(failure)) {
        void scheduleStaleChunkReload();
      }
    }
  };

  const ensureEditor = (): Promise<void> => {
    const content = untracked(file);
    const parent = untracked(host.editorHost);
    if (!content || !parent || !untracked(wantsEditor)) {
      return Promise.resolve();
    }
    if (untracked(editor)) {
      if (editorParent === parent) {
        return Promise.resolve();
      }
      // The view made another host element. The text stays here, so only the undo history is lost.
      removeEditor();
    }
    if (loading?.parent === parent) {
      return loading.done;
    }
    const isSelected = guard();
    const attempt = { parent, done: Promise.resolve() };
    loading = attempt;
    attempt.done = openEditor(
      content,
      parent,
      () => isSelected() && loading === attempt && untracked(host.editorHost) === parent,
    ).finally(() => {
      if (loading === attempt) {
        loading = null;
      }
    });
    return attempt.done;
  };

  const setText = (value: string) => {
    text.set(value);
    untracked(editor)?.setContent(value);
  };

  const updateSaved = (content: FileSidebarContent, value: string, nextHash: string) => {
    const shown = untracked(text);
    savedText.set(value);
    hash = nextHash;
    const isDirty = !(untracked(editor)?.contentEquals(value) ?? shown === value);
    dirty.set(isDirty);
    setFileDraft(content, isDirty ? { content: shown, expectedHash: nextHash } : null);
    notice.set(null);
    // The workspace keeps this object for its tab, so the tab has to open with the saved text.
    content.content = value;
    content.rawText = value;
    if (content.edit) {
      content.edit.hash = nextHash;
    }
  };

  const saveText = async (
    content: FileSidebarContent,
    value: string,
    expectedHash: string,
    isCurrent: () => boolean,
  ) => {
    if (!content.edit) {
      return;
    }
    const outcome = await content.edit.save({ content: value, expectedHash });
    if (!isCurrent()) {
      return;
    }
    if (outcome.ok) {
      updateSaved(content, value, outcome.hash);
    } else if (outcome.code === "conflict") {
      notice.set({ kind: "conflict" });
    } else {
      notice.set({ kind: "error", message: outcome.message });
    }
  };

  /** Runs one save or reload. A failure becomes the notice; a replaced selection stays untouched. */
  const track = async (operation: Promise<void>, isCurrent: () => boolean) => {
    try {
      await operation;
    } catch (cause) {
      if (isCurrent()) {
        notice.set({ kind: "error", message: formatUiError(cause) });
      }
    }
    if (isCurrent()) {
      saving.set(false);
      reloading.set(false);
    }
  };

  const save = async (): Promise<boolean> => {
    const content = untracked(file);
    if (destroyed) {
      return false;
    }
    if (!untracked(dirty) && !untracked(saving)) {
      return true;
    }
    if (!content?.edit || !untracked(editing) || !untracked(dirty) || untracked(saving)) {
      return false;
    }
    const isCurrent = guard();
    saving.set(true);
    notice.set(null);
    await track(saveText(content, untracked(text), hash, isCurrent), isCurrent);
    return isCurrent() && !untracked(dirty) && untracked(notice) === null;
  };

  const resolveConflict = (action: "reload" | "overwrite") => {
    const content = untracked(file);
    const edit = content?.edit;
    if (destroyed || !content || !edit || untracked(saving)) {
      return;
    }
    const isCurrent = guard();
    const localText = untracked(text);
    saving.set(true);
    if (action === "reload") {
      reloading.set(true);
      untracked(editor)?.setEditable(false);
    }
    const operation = async () => {
      const latest = await edit.fetchLatest();
      if (!isCurrent()) {
        return;
      }
      if (!latest) {
        notice.set({
          kind: "error",
          message: t(
            action === "reload"
              ? "chat.detailPanel.reloadFailed"
              : "chat.detailPanel.overwriteLoadFailed",
          ),
        });
        return;
      }
      if (action === "overwrite") {
        await saveText(content, localText, latest.hash, isCurrent);
        return;
      }
      setText(latest.content);
      htmlPreview.discard(latest.content);
      updateSaved(content, latest.content, latest.hash);
      if (!latest.editable) {
        setFileDraft(content, null);
        editing.set(false);
        dirty.set(false);
        const { edit: _removed, ...readOnly } = content;
        host.replaceContent(readOnly);
      }
    };
    void track(operation(), isCurrent);
  };

  const edit = async (requestCurrent: () => boolean = () => true) => {
    const content = untracked(file);
    if (
      destroyed ||
      !content?.edit ||
      untracked(error) ||
      untracked(saving) ||
      untracked(reloading)
    ) {
      return;
    }
    const isSelected = guard();
    const isCurrent = () =>
      isSelected() &&
      requestCurrent() &&
      untracked(file) === content &&
      !untracked(error) &&
      !untracked(saving) &&
      !untracked(reloading);
    host.interact("edit");
    if (!untracked(editing)) {
      presentation.beginEdit();
    }
    htmlPreview.showSource();
    await afterRender(injector);
    if (!isCurrent()) {
      return;
    }
    await ensureEditor();
    const opened = untracked(editor);
    if (!isCurrent() || !opened) {
      return;
    }
    if (untracked(editing)) {
      opened.focus();
      return;
    }
    savedText.set(content.content);
    hash = content.edit.hash;
    dirty.set(false);
    notice.set(null);
    presentation.startEditing();
    editing.set(true);
    opened.setEditable(true);
    await afterRender(injector);
    if (isCurrent()) {
      untracked(editor)?.focus();
    }
  };

  effect(
    () => {
      const request = host.scrollRequest();
      const isWanted = wantsEditor();
      const parent = host.editorHost();
      if (isWanted && parent) {
        const isCurrent = guard();
        void untracked(ensureEditor).then(() => {
          const opened = untracked(editor);
          if (isCurrent() && opened && request !== scrolledTo) {
            scrolledTo = request;
            const line = untracked(host.targetLine);
            if (line !== null) {
              opened.scrollToLine(line, true);
            }
          }
        });
      } else if (!isWanted) {
        scrolledTo = request;
      }
    },
    { injector },
  );
  effect(
    () => {
      const opened = editor();
      const content = file();
      if (!opened || !content) {
        return;
      }
      const isEditing = editing();
      const isEditable = isEditing && !reloading();
      const saved = savedText();
      const isWrapped = presentation.wrap();
      const isHighlighted = presentation.readingMode() === "highlighted";
      const hasFades = host.mobile();
      const matches = presentation.search.matches();
      const currentMatch = matches[presentation.search.currentIndex()] ?? null;
      const targetLine = host.targetLine();
      untracked(() => {
        if (!isEditing) {
          opened.setContent(saved);
        }
        opened.setEditable(isEditable);
        opened.setLineWrapping(isWrapped);
        opened.setSyntaxHighlighting(isHighlighted);
        opened.setScrollFades(hasFades);
        opened.setDecorations({ targetLine, matches, currentMatch });
      });
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    closeEditor();
  });

  return {
    text: text.asReadonly(),
    savedText: savedText.asReadonly(),
    editing: editing.asReadonly(),
    dirty: dirty.asReadonly(),
    saving: saving.asReadonly(),
    notice: notice.asReadonly(),
    loadingEditor: computed(() => wantsEditor() && editor() === null),
    error: error.asReadonly(),
    version: version.asReadonly(),
    edit,
    discard() {
      if (destroyed || !untracked(editing) || untracked(saving)) {
        return;
      }
      const saved = untracked(savedText);
      setText(saved);
      htmlPreview.discard(saved);
      const content = untracked(file);
      if (content) {
        setFileDraft(content, null);
        hash = content.edit?.hash ?? "";
      }
      dirty.set(false);
      notice.set(null);
      editing.set(false);
      presentation.endEdit();
      untracked(editor)?.setEditable(false);
    },
    save,
    reload: () => resolveConflict("reload"),
    overwrite: () => resolveConflict("overwrite"),
    retryEditor() {
      const failure = untracked(error);
      if (isStaleChunkImportError(failure)) {
        const isCurrent = guard();
        void retryStaleChunkReloadWhenReachable({
          canReload: () => isCurrent() && untracked(error) === failure,
        });
      } else {
        error.set(null);
      }
    },
    scrollToLine: (line) => untracked(editor)?.scrollToLine(line, true),
    closeEditor() {
      error.set(null);
      closeEditor();
    },
    select(content) {
      closeEditor();
      error.set(null);
      notice.set(null);
      const next = content?.kind === "file" ? content : null;
      const retained = next?.edit ? readFileDraft(next) : undefined;
      const draft = retained?.content === next?.content ? undefined : retained;
      if (next && retained && !draft) {
        setFileDraft(next, null);
      }
      savedText.set(next?.content ?? "");
      text.set(draft?.content ?? next?.content ?? "");
      hash = draft?.expectedHash ?? next?.edit?.hash ?? "";
      editing.set(draft !== undefined);
      dirty.set(draft !== undefined);
      if (draft) {
        presentation.beginEdit();
      }
    },
  };
}
