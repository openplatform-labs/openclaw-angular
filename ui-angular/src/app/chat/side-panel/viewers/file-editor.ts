import { InjectionToken } from "@angular/core";

export type FileEditorDecorations = {
  targetLine: number | null;
  matches: readonly number[];
  currentMatch: number | null;
};

/** One mounted code editor. Lines are 1-based. */
export type FileEditorHandle = {
  destroy(): void;
  focus(): void;
  /** Keeps the line endings of the text that was set last. */
  getContent(): string;
  /** Compares without regard to the kind of line ending. */
  contentEquals(content: string): boolean;
  /** Equal text must not replace the document, so that selection and undo history stay. */
  setContent(content: string): void;
  setEditable(editable: boolean): void;
  setLineWrapping(wrap: boolean): void;
  setSyntaxHighlighting(highlight: boolean): void;
  setScrollFades(enabled: boolean): void;
  setDecorations(decorations: FileEditorDecorations): void;
  scrollToLine(line: number, center?: boolean): void;
  onDocChanged(listener: (content: string) => void): void;
};

export type FileEditorOptions = {
  parent: HTMLElement;
  content: string;
  name: string;
  language?: string;
  editable: boolean;
  wrap: boolean;
  highlight: boolean;
  scrollFades: boolean;
  /** Check it after loading a language, before touching `parent`. */
  isCurrent: () => boolean;
  onScrollPortRef?: (element: HTMLElement) => void | (() => void);
  onSelectContent: () => void;
  /** Mod-S. */
  onSave: () => void;
};

export type CreateFileEditor = (options: FileEditorOptions) => Promise<FileEditorHandle>;

/**
 * Loads the code editor. Without a provider an opened file reports an error instead of its text;
 * raw text, previews and downloads still work.
 */
export const FILE_EDITOR = new InjectionToken<() => Promise<CreateFileEditor>>("FILE_EDITOR");
