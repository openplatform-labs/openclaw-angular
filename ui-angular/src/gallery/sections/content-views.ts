import {
  ChangeDetectionStrategy,
  Component,
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  inject,
  signal,
} from "@angular/core";
import { CdsButton } from "../../app/shared/carbon/elements/button";
import {
  FilePreviewDialog,
  type FilePreviewFile,
  type FilePreviewStatus,
} from "../../app/shared/content-views/file-preview-dialog";
import { JsonView } from "../../app/shared/content-views/json-view";
import { MarkdownView } from "../../app/shared/content-views/markdown-view";
import { provideContentViews } from "../../app/shared/content-views/provide-content-views";
import { TemplateArtwork } from "../../app/shared/content-views/template-artwork-view";
import { ImageLightbox, type ImageLightboxItem } from "../../app/shared/lightbox/image-lightbox";
import { GalleryState } from "../gallery-state";

function drawing(width: number, height: number, label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><pattern id="p" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#9aa5b1"/></pattern></defs><rect width="100%" height="100%" fill="#e8edf2"/><rect width="100%" height="100%" fill="url(#p)"/><circle cx="${width * 0.7}" cy="${height * 0.35}" r="${height * 0.12}" fill="#c0392b"/><text x="40" y="${height - 40}" font-size="48" font-family="sans-serif" fill="#1f2933">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** A message only shows pictures that are not SVG. */
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPAAAAB4CAIAAABD1OhwAAACBklEQVR42u3du60CQQxA0e2HCmiVnALogHJISKgAYoTQ7IyZjzmSX3gS62q1wfOync4XY9LM9vq73R91w7KzWUGzgrZoVtAsK2iWFTQraMtiBW3RrKBZVtAsK2hW0JbFCpplBc2ygmZZQbOCtixW0CwraJaND9oYN4WeHKxXDpYVNMsKmhW0ZbGCZhey1+OhZATNzm4LU37LWtDsdLYi5Y9Pa0Gz421jzS1NC5qNtCEpt2QtaDbMhtdc0bSg2Rj7o5r3Ni1oVtCCZjvWvKtpQbOttkPN5U0LmhW0oNnuNRc2LWhW0IJmR9Rc0rSbQlM/Q4J2U8h6QnvlYAUtaEELWhyCFjQraEGzghY0K2hBC1rQ4hC0oFlBC5oVtKBZ/20naEELWlguVlyssIIWNOvqW9DsoKbn35WgBS1oYc1t//3bdsaV4aIXhG4KfR/a96HFsbL1BX9xJLR+Y0UcCa1fwRIHK2iWFTTLCpplBc0K2rJYQbOsoFlW0CwraFbQFs0KmmUFzbKCZllBswmDNibNeEKzXjksmhU0ywqaZQXNCtqyWEFbNCtolhU0ywqaFbRlsYJmWUGzrKBZVtCsoC2LFTTLCpplBc2yX4M2xk2hJwfrlYNlBc2ygmYFbVmsoFlW0CwraJYVNCtoy2IFzbKCZllBs6ygWUFbFitolhU0ywqaZQXN5rdP+1PHp1kkJ+oAAAAASUVORK5CYII=";

const pictures = [
  { src: drawing(1200, 800, "One"), title: "one.png" },
  { src: drawing(600, 1200, "Two"), title: "two.png" },
  { src: drawing(1600, 400, "Three"), title: "three.png" },
];
const [first, second] = pictures as [ImageLightboxItem, ImageLightboxItem];

const CODE = `import { signal } from "@angular/core";

/** Counts clicks. */
export function counter(start = 0) {
  const value = signal(start);
  return { value, add: () => value.update((count) => count + 1), description: "A line that is longer than a narrow window" };
}`;

const LONG_CODE = Array.from(
  { length: 60 },
  (_, index) => `const value${index} = compute(${index}); // line ${index + 1}`,
).join("\n");

const DOCUMENT = `# Morning digest

Collects **new messages** and writes a short summary. See [the filters](filters/auto-senders.txt).

## Steps

1. Read the inbox.
2. Group by sender.
   - Leave out newsletters.
   - Keep replies.

> Runs at 7:00 in the time zone of the owner.

| Setting | Default | Meaning |
| --- | --- | --- |
| \`limit\` | 50 | Messages per run |
| \`unread\` | true | Leaves out what was read before |

\`\`\`sh
openclaw run digest --limit 50
\`\`\`
`;

const FILES: readonly FilePreviewFile[] = [
  { path: "SKILL.md", size: "1.2 KB", contents: `---\nname: digest\n---\n${DOCUMENT}` },
  {
    path: "filters/auto-senders.txt",
    size: "418 B",
    contents: "noreply@example.com\nnews@example.com",
  },
  {
    path: "scripts/quarterly-reviews/complete-digest-template-with-a-long-name.ts",
    size: "5 KB",
    contents: `${CODE}\n\n${LONG_CODE}`,
  },
  {
    path: "assets/logo.png",
    size: "2.4 MB",
    contents: "",
    message: "This file cannot be previewed.",
  },
];

type Preview = {
  readonly id: string;
  readonly label: string;
  readonly layout?: "files" | "document";
  readonly files?: readonly FilePreviewFile[];
  readonly notice?: string;
  readonly path?: string;
  readonly query?: string;
  readonly list?: FilePreviewStatus;
  readonly file?: FilePreviewStatus;
};

@Component({
  selector: "gallery-content-views",
  imports: [
    CdsButton,
    FilePreviewDialog,
    GalleryState,
    ImageLightbox,
    JsonView,
    MarkdownView,
    TemplateArtwork,
  ],
  templateUrl: "./content-views.html",
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .artwork {
      display: inline-block;
      width: 24px;
      height: 24px;
      margin-inline-end: var(--space-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ContentViewsSection {
  protected readonly message = `Here is the **plan** with \`inline code\`, a [link](https://example.com/) and *emphasis*.

## What changes

- First item
- Second item with ~~old~~ text
  1. Nested step
- [x] Done
- [ ] Open

> A quote over
> two lines.

\`\`\`ts
${CODE}
\`\`\`

| File | Lines | Owner | What it does | State |
| :--- | ---: | --- | --- | :---: |
| \`src/app/main.ts\` | 120 | Ada | Starts the application and connects the gateway | ok |
| \`src/app/shell.ts\` | 2048 | Grace | Keeps the navigation and the panels in place | [open](https://example.com/) |
| \`src/styles.css\` | 8 | Alan | Loads the tokens | ok |

![Drawing](${PNG})

---

Done.`;
  protected readonly longCode = `\`\`\`ts\n${LONG_CODE}\n\`\`\`\n\n\`\`\`\n${"a very long line without a language ".repeat(8)}\n\`\`\``;
  protected readonly document = DOCUMENT;
  protected readonly rtl =
    "مرحبا **بالعالم**\n\n- عنصر أول\n- عنصر ثان\n\n> اقتباس\n\n| الاسم | الحجم |\n| --- | --- |\n| ملف | 12 |";
  protected readonly unsafe = [
    'Before <b onclick="window.hacked = true">bold</b>',
    '<img src=x onerror="window.hacked = true">',
    "<script>window.hacked = true</script>",
    '<iframe srcdoc="<script>parent.hacked = true</script>"></iframe>',
    "<style>body { display: none !important }</style>",
    '<div style="position:fixed;inset:0;background:red;z-index:99999">cover</div>',
    "[script link](javascript:window.hacked=true)",
    '| <img src=x onerror="window.hacked = true"> |\n| --- |\n| cell |',
    "After",
  ].join("\n\n");
  protected readonly json = {
    session: "agent:main:web",
    tokens: 18432,
    ready: true,
    owner: null,
    tools: [
      { name: "read", calls: 12 },
      { name: "write", calls: 3 },
    ],
    text: "<img src=x onerror=alert(1)>",
  };
  protected readonly diagram = "```mermaid\ngraph LR\n  Inbox --> Filter\n  Filter --> Digest\n```";
  protected readonly files = FILES;

  protected readonly shown = signal<ImageLightboxItem | null>(null);
  protected readonly preview = signal<Preview | null>(null);
  protected readonly activePath = signal("");
  protected readonly query = signal("");

  protected readonly viewers: readonly {
    readonly id: string;
    readonly label: string;
    readonly item: ImageLightboxItem;
  }[] = [
    { id: "view-image", label: "Image", item: first },
    {
      id: "view-gallery",
      label: "Gallery",
      item: { ...second, gallery: { index: 1, items: pictures.map((item) => async () => item) } },
    },
    {
      id: "view-problem",
      label: "Failing neighbour",
      item: {
        ...first,
        gallery: { index: 0, items: [async () => first, () => Promise.reject(new Error("Gone"))] },
        loadDisplayImage: () => Promise.reject(new Error("Not now")),
      },
    },
    {
      id: "view-video",
      label: "Video",
      item: {
        kind: "video",
        src: "data:video/mp4;base64,AAAA",
        originalSrc: "https://example.com/demo.mp4",
        title: "demo.mp4",
        gallery: { index: 0, items: [async () => null, async () => null] },
      },
    },
    {
      id: "view-files",
      label: "Files",
      item: {
        ...first,
        gallery: {
          index: 1,
          filePreview: {
            initial: { src: "", title: "SKILL.md", document: { contents: DOCUMENT } },
            returnFocusTarget: globalThis.document.body,
          },
          items: [
            async () => first,
            async () => ({ src: "", title: "SKILL.md", document: { contents: DOCUMENT } }),
            async () => ({ src: "", title: "server.log", document: { contents: LONG_CODE } }),
          ],
        },
      },
    },
  ];
  protected readonly previews: readonly Preview[] = [
    { id: "files", label: "Files", path: "SKILL.md" },
    { id: "files-long", label: "Long file", path: FILES[2]!.path },
    { id: "files-none", label: "No match", query: "no such text" },
    { id: "files-loading", label: "Loading", list: { loading: true } },
    {
      id: "files-error",
      label: "Error",
      file: { error: new Error("The gateway is not connected.") },
    },
    { id: "files-message", label: "Without preview", path: "assets/logo.png" },
    {
      id: "tree",
      label: "Document",
      layout: "document",
      path: "SKILL.md",
      notice: "This template was changed after you installed it.",
    },
    { id: "tree-empty", label: "Empty document", layout: "document", files: [] },
  ];

  constructor() {
    const injector = createEnvironmentInjector(
      [provideContentViews()],
      inject(EnvironmentInjector),
    );
    inject(DestroyRef).onDestroy(() => injector.destroy());
  }

  protected open(preview: Preview): void {
    this.activePath.set(preview.path ?? "");
    this.query.set(preview.query ?? "");
    this.preview.set(preview);
  }
}
