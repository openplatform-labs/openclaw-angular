import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { setFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import type {
  ChatDetailPanelContent,
  FileSidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { eventually } from "../../../media/previews/testing/preview-page";
import { createDetailPanel, type DetailPanelProps } from "../detail-panel";
import { FILE_EDITOR } from "../file-editor";
import { createFileToolbar } from "../file-actions";
import { scriptedEditors, type ScriptedEditor } from "./scripted-editor";

/** Test support only. */
export function textFile(
  content: string,
  overrides: Partial<FileSidebarContent> = {},
): FileSidebarContent {
  const file: FileSidebarContent = {
    kind: "file",
    path: "notes.txt",
    name: "notes.txt",
    draftKey: crypto.randomUUID(),
    content,
    ...overrides,
  };
  // Drafts are kept for the whole document, so they would reach the next test.
  onTestFinished(() => setFileDraft(file, null));
  return file;
}

export function editableFile(
  content = "before",
  edit: Partial<NonNullable<FileSidebarContent["edit"]>> = {},
  overrides: Partial<FileSidebarContent> = {},
): FileSidebarContent {
  return textFile(content, {
    edit: { hash: "hash-1", save: vi.fn(), fetchLatest: vi.fn(), ...edit },
    ...overrides,
  });
}

/** The detail panel with the elements that a view gives it. */
export function mountDetail(
  content: ChatDetailPanelContent | null,
  patch: Partial<DetailPanelProps> = {},
  loadEditor?: () => Promise<void>,
) {
  const editors = scriptedEditors(loadEditor);
  const injector = createPageInjector([{ provide: FILE_EDITOR, useValue: editors.provide }]);
  const props = signal<DetailPanelProps>({ content, attachmentRuntime: {}, ...patch });
  const root = document.createElement("div");
  const editorHost = document.createElement("div");
  const searchInput = document.createElement("input");
  const searchToggle = document.createElement("button");
  root.append(searchToggle, searchInput, editorHost);
  document.body.append(root);
  onTestFinished(() => root.remove());
  const panel = createDetailPanel(
    props,
    {
      editorHost: () => editorHost,
      searchInput: () => searchInput,
      searchToggle: () => searchToggle,
    },
    { injector },
  );
  const toolbar = createFileToolbar(panel);
  searchInput.addEventListener("keydown", (event) => panel.presentation.search.keydown(event));
  const editor = (): ScriptedEditor => {
    const mounted = editors.mounted.at(-1);
    if (!mounted || mounted.destroyed) {
      throw new Error("No editor is mounted.");
    }
    return mounted;
  };
  TestBed.tick();
  return {
    panel,
    toolbar,
    props,
    root,
    editorHost,
    searchInput,
    searchToggle,
    editors: editors.mounted,
    editor,
    update(next: Partial<DetailPanelProps>) {
      props.update((current) => ({ ...current, ...next }));
      TestBed.tick();
    },
    close: () => injector.destroy(),
    /** Waits for the editor of the file on screen. */
    async editorReady(): Promise<ScriptedEditor> {
      await eventually(() => {
        if (panel.edit.loadingEditor()) {
          throw new Error("The editor is still loading.");
        }
        editor();
      });
      return editor();
    },
    /** Starts editing, and types when `text` is given. */
    async beginEdit(text?: string): Promise<ScriptedEditor> {
      void panel.edit.edit();
      await eventually(() => {
        if (!panel.edit.editing() || !editor().editable) {
          throw new Error("The file is not editable yet.");
        }
      });
      if (text !== undefined) {
        editor().type(text);
        TestBed.tick();
      }
      return editor();
    },
  };
}

/** The composer fields that attaching a file uses. */
export function composerProps(overrides: Partial<ChatComposerProps> = {}): ChatComposerProps {
  return {
    paneId: crypto.randomUUID(),
    sessionKey: "main",
    currentAgentId: "main",
    connected: true,
    canSend: true,
    disabledReason: null,
    sending: false,
    messages: [],
    stream: null,
    queue: [],
    draft: "",
    modelCatalog: [],
    modelSwitching: false,
    sessions: null,
    selectedSession: undefined,
    assistantName: "OpenClaw",
    onDraftChange: vi.fn(),
    onSend: vi.fn(),
    onQueueRemove: vi.fn(),
    ...overrides,
  };
}
