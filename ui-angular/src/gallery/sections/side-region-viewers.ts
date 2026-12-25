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
import type { ChatDetailSlotProps } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import type {
  AttachmentSidebarContent,
  ChatDetailPanelContent,
  FileSidebarContent,
  FileSidebarNavigation,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { provideFileEditor } from "../../app/chat/side-panel/files/file-editor-provider";
import { ChatDetailPanel } from "../../app/chat/side-panel/viewers/chat-detail-panel";
import { ChatDetailSlot } from "../../app/chat/side-panel/viewers/chat-detail-slot";
import { FILE_EDITOR, type CreateFileEditor } from "../../app/chat/side-panel/viewers/file-editor";
import { APPLICATION_GATEWAY } from "../../app/core/gateway/gateway.service";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { GalleryState } from "../gallery-state";

const forever = () => new Promise<never>(() => undefined);
const later = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 300));

const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" width="320" height="200">
  <rect width="320" height="200" fill="#8ab6d6"/>
  <circle cx="250" cy="50" r="24" fill="#f7d774"/>
  <path d="M0 140h320v60H0z" fill="#2f6690"/>
  <path d="M90 140h110l-20 28H112z" fill="#a4452c"/>
  <path d="M140 60v76H98z" fill="#fff"/>
</svg>
`;
const PICTURE_URL = `data:image/svg+xml;utf8,${encodeURIComponent(PICTURE)}`;
/** Attachments are shown from an address of the page, not from data. */
const address = (content: string, type: string) =>
  URL.createObjectURL(new Blob([content], { type }));
const TIDES = "06:12 high\n12:30 low\n18:41 high\n";

const SOURCE = `import { signal } from "@angular/core";

/** Counts the boats that are at home. */
export class Harbour {
  private readonly boats = signal<readonly string[]>([]);

  land(boat: string): boolean {
    if (this.boats().length >= 42) {
      return false; // No berth left.
    }
    this.boats.update((all) => [...all, boat]);
    return true;
  }
}
`;

const MARKDOWN = `# The harbour wall

Four stones are **loose**, all of them on the north side. See \`src/harbour.ts:8\`.

| Stone | Side  | State |
| ----- | ----- | ----- |
| 12    | North | Loose |
| 13    | North | Gone  |

- [x] Close the pier
- [ ] Bring new stones

\`\`\`ts
harbour.close({ side: "north" });
\`\`\`
`;

const bytes = () => later(new Blob([SOURCE]));
const link = () => later({ url: "/file", filename: "wall.md" });
const download = async () => ({ blob: await bytes(), filename: "file.txt" });

function file(
  path: string,
  content: string,
  extra: Partial<FileSidebarContent> = {},
): FileSidebarContent {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return {
    kind: "file",
    path,
    name,
    content,
    root: "/work/harbour",
    draftKey: crypto.randomUUID(),
    download,
    ...extra,
  };
}

/** A file on a Gateway that keeps what is saved. */
function editable(
  path: string,
  content: string,
  save: NonNullable<FileSidebarContent["edit"]>["save"] = async () =>
    later({ ok: true as const, hash: "2" }),
): FileSidebarContent {
  return file(path, content, {
    edit: {
      hash: "1",
      save,
      fetchLatest: async () => ({ content: `// Newer\n${content}`, hash: "2", editable: true }),
    },
  });
}

const attachment = (patch: Partial<AttachmentSidebarContent>): AttachmentSidebarContent => ({
  kind: "attachment",
  title: "attachment",
  ...patch,
});

/** One panel as the chat shows it, brought into its state after it is drawn. */
@Component({
  selector: "gallery-viewer",
  imports: [ChatDetailPanel],
  template: `
    <openclaw-chat-detail-panel
      class="chat-sidebar"
      [content]="content()"
      [embedded]="phone() || embedded()"
      [filePresentation]="phone() ? 'mobile' : 'desktop'"
      [fileNavigation]="navigation()"
      [fileBack]="back()"
      [attachmentChat]="chat()"
      [onRevealInWorkspace]="nothing"
      [onBrowseFiles]="nothing"
      [onOpenImage]="nothing"
      [onOpenWorkspaceFile]="nothing"
    />
  `,
  styles: `
    :host {
      display: flex;
      height: 340px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--panel);
    }

    :host(.phone) {
      width: min(100%, 390px);
      height: 420px;
    }
  `,
  host: { "[class.phone]": "phone()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryViewer {
  readonly content = input.required<ChatDetailPanelContent | null>();
  readonly phone = input(false);
  readonly embedded = input(false);
  readonly navigation = input<FileSidebarNavigation | null>(null);
  readonly chat = input<ChatComposerProps>();
  readonly query = input("");
  /** Starts editing and types this. */
  readonly typed = input<string>();
  readonly saves = input(false);

  protected readonly nothing = () => {};
  protected readonly back = () => (this.phone() ? { label: "Files", onBack: this.nothing } : null);
  private readonly view = viewChild.required(ChatDetailPanel);

  constructor() {
    afterNextRender(() => void this.prepare());
  }

  private async prepare(): Promise<void> {
    const { edit, presentation } = this.view().context.panel;
    if (this.query()) {
      presentation.search.toggle();
      presentation.search.setQuery(this.query());
    }
    const typed = this.typed();
    if (typed === undefined) {
      return;
    }
    await edit.edit();
    const text = await this.waitFor(() =>
      this.view()
        .context.elements.editorHost()
        ?.querySelector<HTMLElement>("[contenteditable=true]"),
    );
    text.focus();
    document.execCommand("insertText", false, typed);
    text.blur();
    if (this.saves()) {
      await later(undefined);
      await edit.save();
    }
  }

  private async waitFor<T>(read: () => T | null | undefined): Promise<T> {
    for (;;) {
      const value = read();
      if (value) {
        return value;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}

@Component({
  selector: "gallery-viewer-loading",
  imports: [GalleryViewer],
  template: `<gallery-viewer [content]="content()" [phone]="phone()" />`,
  providers: [{ provide: FILE_EDITOR, useValue: forever }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryViewerLoading {
  readonly content = input.required<ChatDetailPanelContent>();
  readonly phone = input(false);
}

/** The first try fails, as when the connection is lost while the editor loads. */
@Component({
  selector: "gallery-viewer-failing",
  imports: [GalleryViewer],
  template: `<gallery-viewer [content]="content()" [phone]="phone()" />`,
  providers: [
    {
      provide: FILE_EDITOR,
      useFactory: (): (() => Promise<CreateFileEditor>) => {
        const injector = inject(EnvironmentInjector);
        let failed = false;
        return async () => {
          if (!failed) {
            failed = true;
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
class GalleryViewerFailing {
  readonly content = input.required<ChatDetailPanelContent>();
  readonly phone = input(false);
}

type State = {
  name: string;
  label: string;
  content: ChatDetailPanelContent | null;
  query?: string;
  typed?: string;
  saves?: boolean;
  navigation?: FileSidebarNavigation;
};

const conflict = async () => ({ ok: false as const, code: "conflict" as const });
const denied = async (): Promise<never> => {
  throw new Error("The disk is full.");
};

/** Files, images, attachments and texts beside the chat, in every state. */
@Component({
  selector: "gallery-side-region-viewers",
  imports: [
    ChatDetailSlot,
    GalleryState,
    GalleryViewer,
    GalleryViewerFailing,
    GalleryViewerLoading,
  ],
  template: `
    @for (state of states; track state.name) {
      <gallery-state [label]="state.label">
        <gallery-viewer
          [attr.data-viewer]="state.name"
          [content]="state.content"
          [query]="state.query ?? ''"
          [typed]="state.typed"
          [saves]="state.saves ?? false"
          [navigation]="state.navigation ?? null"
        />
      </gallery-state>
    }
    <gallery-state label="Pasted text of the draft">
      <gallery-viewer data-viewer="paste" [content]="pasted" [chat]="chat" />
    </gallery-state>
    <gallery-state label="The editor loads">
      <gallery-viewer-loading [content]="loading" />
    </gallery-state>
    <gallery-state label="The editor could not be loaded">
      <gallery-viewer-failing data-viewer="failed" [content]="failing" />
    </gallery-state>
    @for (props of unavailable; track props) {
      <gallery-state label="No access to the content">
        <app-chat-detail-slot [props]="props" />
      </gallery-state>
    }
    <div class="phones">
      @for (state of phones; track state.name) {
        <gallery-state [label]="'Phone: ' + state.label">
          <gallery-viewer
            [attr.data-viewer]="'phone-' + state.name"
            [phone]="true"
            [content]="state.content"
            [query]="state.query ?? ''"
            [typed]="state.typed"
            [saves]="state.saves ?? false"
          />
        </gallery-state>
      }
      <gallery-state label="Phone: the editor could not be loaded">
        <gallery-viewer-failing [content]="phoneFailing" [phone]="true" />
      </gallery-state>
    </div>
  `,
  styles: `
    .phones {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 390px), 1fr));
      gap: 0 var(--space-4);
    }
  `,
  providers: [
    provideFileEditor(),
    { provide: APPLICATION_GATEWAY, useFactory: () => createCardsContext().gateway },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SideRegionViewersSection {
  private readonly attachments = signal<ChatAttachment[]>([
    {
      id: "paste",
      mimeType: "text/plain",
      fileName: "pasted-text.txt",
      origin: "paste",
      dataUrl: `data:text/plain,${encodeURIComponent(SOURCE)}`,
    },
  ]);

  protected readonly states: readonly State[] = [
    {
      name: "code",
      label: "A file, opened at line 8",
      content: editable("src/harbour.ts", SOURCE),
      navigation: { line: 8 },
    },
    { name: "read", label: "A file that cannot be changed", content: file("notes.txt", "Tides\n") },
    { name: "markdown", label: "Markdown", content: editable("docs/wall.md", MARKDOWN) },
    { name: "search", label: "Search", content: file("src/search.ts", SOURCE), query: "boat" },
    {
      name: "edit",
      label: "Editing",
      content: editable("src/edit.ts", SOURCE),
      typed: "// Mended\n",
    },
    {
      name: "conflict",
      label: "The file has changed since",
      content: editable("src/conflict.ts", SOURCE, conflict),
      typed: "// Mine\n",
      saves: true,
    },
    {
      name: "error",
      label: "Not saved",
      content: editable("src/error.ts", SOURCE, denied),
      typed: "// Mine\n",
      saves: true,
    },
    { name: "svg", label: "An SVG file", content: editable("art/boat.svg", PICTURE) },
    {
      name: "image-file",
      label: "An image file",
      content: {
        kind: "image",
        src: PICTURE_URL,
        title: "boat.png",
        file: { path: "art/boat.png", root: "/work/harbour", download },
      },
    },
    {
      name: "image",
      label: "A picture of the chat",
      content: { kind: "image", src: PICTURE_URL, title: "The harbour" },
    },
    {
      name: "fallback",
      label: "A file without a preview",
      content: attachment({
        title: "stones.zip",
        mimeType: "application/zip",
        file: { path: "out/stones.zip", root: "/work/harbour", download },
      }),
    },
    {
      name: "text",
      label: "A text attachment",
      content: attachment({
        title: "tides.txt",
        mimeType: "text/plain",
        src: address(TIDES, "text/plain"),
      }),
    },
    {
      name: "attached-image",
      label: "An image attachment",
      content: attachment({
        title: "boat.svg",
        mimeType: "image/svg+xml",
        src: address(PICTURE, "image/svg+xml"),
        width: 320,
        height: 200,
      }),
    },
    {
      name: "failed-image",
      label: "An image attachment that cannot be shown",
      content: attachment({
        title: "broken.png",
        mimeType: "image/png",
        src: address("no picture", "image/png"),
      }),
    },
    {
      name: "file",
      label: "An attachment to download",
      content: attachment({ title: "stones.zip", mimeType: "application/zip", download: bytes }),
    },
    {
      name: "tool",
      label: "Text of a tool",
      content: { kind: "markdown", content: MARKDOWN },
    },
    {
      name: "message-file",
      label: "A file whose text came with the message",
      content: {
        kind: "markdown",
        content: MARKDOWN,
        fileDownload: { path: "docs/wall.md", name: "wall.md", download: link },
      },
    },
    { name: "empty", label: "Nothing", content: null },
  ];
  protected readonly phones: readonly State[] = [
    { name: "code", label: "file", content: editable("src/harbour.ts", SOURCE) },
    { name: "markdown", label: "markdown", content: editable("docs/wall.md", MARKDOWN) },
    { name: "search", label: "search", content: file("src/search.ts", SOURCE), query: "boat" },
    {
      name: "edit",
      label: "editing",
      content: editable("src/phone-edit.ts", SOURCE),
      typed: "// Mended\n",
    },
    {
      name: "conflict",
      label: "the file has changed since",
      content: editable("src/phone-conflict.ts", SOURCE, conflict),
      typed: "// Mine\n",
      saves: true,
    },
    {
      name: "image",
      label: "image file",
      content: {
        kind: "image",
        src: PICTURE_URL,
        title: "boat.png",
        file: { path: "art/boat.png", root: "/work/harbour", download },
      },
    },
    { name: "svg", label: "SVG file", content: editable("art/phone-boat.svg", PICTURE) },
    {
      name: "text",
      label: "text attachment",
      content: attachment({
        title: "tides.txt",
        mimeType: "text/plain",
        src: address(TIDES, "text/plain"),
      }),
    },
    {
      name: "fallback",
      label: "a file without a preview",
      content: attachment({
        title: "stones.zip",
        mimeType: "application/zip",
        file: { path: "out/stones.zip", root: "/work/harbour", download },
      }),
    },
    {
      name: "message-file",
      label: "a file of the message",
      content: {
        kind: "markdown",
        content: MARKDOWN,
        fileDownload: { path: "docs/wall.md", name: "wall.md", download: link },
      },
    },
  ];
  protected readonly pasted = attachment({
    attachmentKind: "document",
    title: "pasted-text.txt",
    mimeType: "text/plain",
    plainText: true,
    sourceIdentity: "paste",
    src: address(SOURCE, "text/plain"),
  });
  // SAFETY: the pasted text actions read only these fields.
  protected readonly chat = {
    getAttachments: () => this.attachments(),
    attachments: this.attachments(),
    onAttachmentsChange: (next: ChatAttachment[]) => this.attachments.set(next),
    draft: "",
    onDraftChange: () => {},
    onOpenSidebar: () => {},
  } as unknown as ChatComposerProps;
  protected readonly loading = file("src/loading.ts", SOURCE);
  protected readonly failing = file("src/failed.ts", SOURCE);
  protected readonly phoneFailing = file("src/phone-failed.ts", SOURCE);
  protected readonly unavailable = [
    { kind: "unavailable", message: "The file was deleted from the workspace.", permission: false },
    { kind: "unavailable", message: "Ask an administrator for access.", permission: true },
  ].map(
    // SAFETY: the slot shows this content without reading the page.
    (content) => ({ content, host: {}, chat: {} }) as unknown as ChatDetailSlotProps,
  );
}
