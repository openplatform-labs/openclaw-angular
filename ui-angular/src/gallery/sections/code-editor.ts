import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import type { DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import type {
  FileSidebarContent,
  FileSidebarNavigation,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { provideFileEditor } from "../../app/chat/side-panel/files/file-editor-provider";
import { ChatDetailPanel } from "../../app/chat/side-panel/viewers/chat-detail-panel";
import { FILE_EDITOR, type CreateFileEditor } from "../../app/chat/side-panel/viewers/file-editor";
import { DiffBlock } from "../../app/chat/tools/cards/diff-block";
import { createDiffPresentation } from "../../app/chat/tools/cards/diff-presentation";
import { Button } from "../../app/shared/ui/button";
import { GalleryState } from "../gallery-state";

/** One file in the detail panel, as a chat shows it. */
@Component({
  selector: "gallery-file",
  imports: [ChatDetailPanel],
  template: `
    <openclaw-chat-detail-panel
      [embedded]="true"
      [content]="content()"
      [filePresentation]="presentation()"
      [fileNavigation]="navigation()"
    />
  `,
  styles: `
    :host {
      display: block;
      height: 320px;
      overflow: hidden;
      border: 1px solid var(--border);
    }

    :host(.phone) {
      max-width: 390px;
    }

    openclaw-chat-detail-panel {
      display: flex;
      height: 100%;
    }
  `,
  host: { "[class.phone]": "presentation() === 'mobile'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryFile {
  readonly content = input.required<FileSidebarContent>();
  readonly presentation = input<"desktop" | "mobile">("desktop");
  readonly navigation = input<FileSidebarNavigation | null>(null);
  readonly query = input("");
  readonly edits = input(false);

  private readonly view = viewChild.required(ChatDetailPanel);

  constructor() {
    afterNextRender(() => {
      const { edit, presentation } = this.view().context.panel;
      if (this.query()) {
        presentation.search.toggle();
        presentation.search.setQuery(this.query());
      }
      if (this.edits()) {
        void edit.edit();
      }
    });
  }
}

/** The first try fails, as when the connection is lost while the editor loads. */
@Component({
  selector: "gallery-file-failing",
  imports: [GalleryFile],
  template: `<gallery-file data-file="failed" [content]="content()" />`,
  providers: [
    {
      provide: FILE_EDITOR,
      useFactory: (): (() => Promise<CreateFileEditor>) => {
        const injector = inject(EnvironmentInjector);
        let tries = 0;
        return async () => {
          tries += 1;
          if (tries === 1) {
            throw new Error("The code editor could not be loaded.");
          }
          const { CodeEditor } = await import("../../app/chat/side-panel/files/code-editor");
          return injector.get(CodeEditor).create;
        };
      },
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryFailingFile {
  readonly content = input.required<FileSidebarContent>();
}

@Component({
  selector: "gallery-file-loading",
  imports: [GalleryFile],
  template: `<gallery-file [content]="content()" />`,
  providers: [{ provide: FILE_EDITOR, useValue: () => new Promise<never>(() => undefined) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryLoadingFile {
  readonly content = input.required<FileSidebarContent>();
}

const SOURCE = `import { signal } from "@angular/core";

/** Counts the lobsters that are at home. */
export class Harbour<T extends { name: string }> {
  private readonly boats = signal<readonly T[]>([]);
  static readonly LIMIT = 0x2a;

  @Input() label = \`Boats: \${this.boats().length}\`;

  async land(boat: T): Promise<boolean> {
    if (this.boats().length >= Harbour.LIMIT || boat.name === "") {
      return false; // No berth left.
    }
    this.boats.update((all) => [...all, boat]);
    return /^[a-z]+$/u.test(boat.name) && true;
  }
}
`;

const HEBREW = `שלום עולם! זהו קובץ טקסט בעברית.
השורה השנייה כוללת English words וגם מספרים: 1234.
العربية: مرحبا بالعالم (نص للاختبار)
const greeting = "שלום"; // הערה
a\u202eb: a hidden mark that turns the direction
`;

/** A store of files that answers like the Gateway: a save needs the hash that was read. */
function editable(name: string, content: string, saved = content): FileSidebarContent {
  let stored = saved;
  let revision = saved === content ? 1 : 2;
  return {
    kind: "file",
    path: `src/${name}`,
    name,
    content,
    draftKey: name,
    edit: {
      hash: "1",
      save: async ({ content: next, expectedHash }) => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        if (expectedHash !== String(revision)) {
          return { ok: false, code: "conflict" };
        }
        stored = next;
        revision += 1;
        return { ok: true, hash: String(revision) };
      },
      fetchLatest: async () => ({ content: stored, hash: String(revision), editable: true }),
    },
  };
}

const readOnly = (name: string, content: string): FileSidebarContent => ({
  kind: "file",
  path: `src/${name}`,
  name,
  content,
  draftKey: name,
});

const DIFF: readonly DiffLine[] = [
  { kind: "ctx", text: "export function land(boat: Boat) {", lineNo: 10 },
  { kind: "ctx", text: "  if (harbour.isFull) {", lineNo: 11 },
  { kind: "del", text: "    return false; // No berth left", lineNo: 12 },
  { kind: "add", text: "    return queue(boat); // Wait for a berth", lineNo: 12 },
  { kind: "ctx", text: "  }", lineNo: 13 },
  { kind: "del", text: '  log("landed", 1);', lineNo: 14 },
  { kind: "add", text: '  log("docked", 2);', lineNo: 14 },
  { kind: "ctx", text: "}", lineNo: 15 },
  { kind: "ctx", text: "", lineNo: 16 },
  { kind: "ctx", text: "export const LIMIT = 42;", lineNo: 17 },
];

/** The code editor of a file (CodeMirror), and the colours and folds of a diff. */
@Component({
  selector: "gallery-code-editor",
  imports: [Button, DiffBlock, GalleryFailingFile, GalleryFile, GalleryLoadingFile, GalleryState],
  template: `
    <gallery-state label="Reading, opened at line 10">
      <gallery-file data-file="read" [content]="read" [navigation]="line" />
    </gallery-state>
    <gallery-state label="Editing">
      <button appButton kind="tertiary" type="button" (click)="isOpen.set(!isOpen())">
        {{ isOpen() ? "Leave the file" : "Open the file" }}
      </button>
      @if (isOpen()) {
        <gallery-file data-file="edit" [edits]="true" [content]="edit" />
      }
    </gallery-state>
    <gallery-state label="Editing a file that someone else has changed">
      <gallery-file data-file="conflict" [edits]="true" [content]="conflict" />
    </gallery-state>
    <gallery-state label="Search">
      <gallery-file data-file="search" query="boat" [content]="search" />
    </gallery-state>
    <gallery-state label="Phone">
      <gallery-file data-file="phone" presentation="mobile" [content]="phone" />
    </gallery-state>
    <gallery-state label="Right-to-left text">
      <gallery-file data-file="rtl" [content]="hebrew" />
    </gallery-state>
    <gallery-state label="Right-to-left page">
      <gallery-file data-file="rtl-page" dir="rtl" [content]="hebrewPage" />
    </gallery-state>
    <gallery-state label="Loading">
      <gallery-file-loading [content]="loading" />
    </gallery-state>
    <gallery-state label="Not loaded, with retry">
      <gallery-file-failing [content]="failed" />
    </gallery-state>
    <gallery-state label="1 MB">
      <button appButton kind="tertiary" type="button" data-open-large (click)="openLarge()">
        Open a file of 1 MB
      </button>
      @if (large(); as content) {
        <gallery-file data-file="large" [content]="content" />
      }
    </gallery-state>
    <gallery-state label="Diff in a tool card">
      <app-diff-block [lines]="diff" [file]="diffFile" />
    </gallery-state>
    <gallery-state label="Diff that folds">
      <div data-diff="folds">
        <button appButton kind="tertiary" type="button" (click)="folding.collapse(true)">
          Collapse functions
        </button>
        <app-diff-block [lines]="foldedDiff" [file]="diffFile" [presentation]="folding" />
      </div>
    </gallery-state>
  `,
  styles: `
    [data-diff="folds"] ::ng-deep .chat-diff__gutter {
      position: relative;
      width: 52px;
    }
  `,
  providers: [provideFileEditor()],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class CodeEditorSection {
  protected readonly isOpen = signal(true);
  protected readonly large = signal<FileSidebarContent | null>(null);
  protected readonly line: FileSidebarNavigation = { line: 10 };
  protected readonly read = readOnly("harbour.ts", SOURCE);
  protected readonly edit = editable("editable.ts", SOURCE);
  protected readonly conflict = editable(
    "conflict.ts",
    SOURCE,
    `// Someone was faster.\n${SOURCE}`,
  );
  protected readonly search = readOnly("search.ts", SOURCE);
  protected readonly phone = editable(
    "phone.py",
    'def land(boat):\n    """Docks."""\n    return 42\n',
  );
  protected readonly hebrew = editable("שלום.txt", HEBREW);
  protected readonly hebrewPage = editable("שלום-2.txt", HEBREW);
  protected readonly loading = readOnly("loading.ts", SOURCE);
  protected readonly failed = readOnly("failed.ts", SOURCE);
  protected readonly diff = DIFF;
  protected readonly foldedDiff = DIFF.map((line) => ({ ...line }));
  protected readonly diffFile = { path: "src/harbour.ts" };
  protected readonly folding = createDiffPresentation({
    lines: this.foldedDiff,
    file: this.diffFile,
  });

  protected openLarge(): void {
    const block = `export const row = { id: 1234, name: "A line of an ordinary file", ok: true };\n`;
    this.large.set(editable("large.ts", block.repeat(Math.ceil(1_048_576 / block.length))));
  }
}
