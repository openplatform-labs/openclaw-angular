import type { CreateFileEditor, FileEditorDecorations, FileEditorOptions } from "../file-editor";

/** Test support only. */
const lines = (text: string) => text.split(/\r\n?|\n/);

/** Like the real editor: the first line ending decides, and unchanged text keeps its own. */
const separatorOf = (text: string) => /\r\n|\r|\n/.exec(text)?.[0] ?? "\n";

/** One mounted editor. It keeps text and undo history and shows them to the test. */
export class ScriptedEditor {
  readonly element = document.createElement("div");
  editable: boolean;
  wrap: boolean;
  highlight: boolean;
  scrollFades: boolean;
  destroyed = false;
  decorations: FileEditorDecorations = { targetLine: null, matches: [], currentMatch: null };
  readonly scrolledTo: number[] = [];
  readonly calls: string[] = [];
  private listener: ((content: string) => void) | null = null;
  private source: string;
  private document: readonly string[];
  private separator: string;
  private readonly history: (readonly string[])[] = [];

  constructor(readonly options: FileEditorOptions) {
    this.source = options.content;
    this.document = lines(options.content);
    this.separator = separatorOf(options.content);
    this.editable = options.editable;
    this.wrap = options.wrap;
    this.highlight = options.highlight;
    this.scrollFades = options.scrollFades;
    this.element.tabIndex = -1;
    options.parent.append(this.element);
  }

  get text(): string {
    return this.document.join("\n") === lines(this.source).join("\n")
      ? this.source
      : this.document.join(this.separator);
  }

  get hasFocus(): boolean {
    return document.activeElement === this.element;
  }

  /** Typing. A read-only editor ignores it. */
  type(text: string): void {
    if (!this.editable) {
      return;
    }
    this.history.push(this.document);
    this.document = lines(text);
    this.listener?.(this.text);
  }

  undo(): void {
    const previous = this.history.pop();
    if (previous) {
      this.document = previous;
      this.listener?.(this.text);
    }
  }

  readonly create: CreateFileEditor = async () => ({
    destroy: () => {
      this.destroyed = true;
      this.element.remove();
    },
    focus: () => this.element.focus(),
    getContent: () => this.text,
    contentEquals: (content) => lines(content).join("\n") === this.document.join("\n"),
    setContent: (content) => {
      this.source = content;
      this.separator = separatorOf(content);
      if (lines(content).join("\n") !== this.document.join("\n")) {
        this.calls.push("setContent");
        this.document = lines(content);
        this.listener?.(this.text);
      }
    },
    setEditable: (editable) => {
      this.editable = editable;
    },
    setLineWrapping: (wrap) => {
      this.wrap = wrap;
    },
    setSyntaxHighlighting: (highlight) => {
      this.highlight = highlight;
    },
    setScrollFades: (enabled) => {
      this.scrollFades = enabled;
    },
    setDecorations: (decorations) => {
      this.calls.push("setDecorations");
      this.decorations = decorations;
    },
    scrollToLine: (line) => void this.scrolledTo.push(line),
    onDocChanged: (listener) => {
      this.listener = listener;
    },
  });
}

/** The value for FILE_EDITOR, and every editor it made. */
export function scriptedEditors(load: () => Promise<void> = async () => {}) {
  const mounted: ScriptedEditor[] = [];
  return {
    mounted,
    provide: async (): Promise<CreateFileEditor> => {
      await load();
      return (options) => {
        const editor = new ScriptedEditor(options);
        mounted.push(editor);
        return editor.create(options);
      };
    },
  };
}
