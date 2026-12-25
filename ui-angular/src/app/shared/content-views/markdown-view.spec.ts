import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerViews } from "../content/testing/markdown-fixture";
import type { MermaidRenderer } from "../content/mermaid-diagram";
import { installDialogDom, openModals, press } from "../dialogs/testing/dialog-dom";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { JsonView } from "./json-view";
import { MarkdownView } from "./markdown-view";
import { createMermaidView } from "./mermaid-view";
import { provideContentViews } from "./provide-content-views";
import { createTableDialogView } from "./table-dialog";

@Component({
  imports: [JsonView, MarkdownView],
  template: `
    <app-markdown-view
      [source]="source()"
      [variant]="variant()"
      [options]="options()"
      (fileLinks)="fileLinks($event)"
      (imageOpen)="images.push($event)"
    />
    <app-json-view [value]="json()" [interactive]="interactive()" [label]="jsonLabel()" />
  `,
})
class Page {
  readonly source = signal("");
  readonly variant = signal<"message" | "document">("message");
  readonly options = signal<MarkdownRenderOptions>({});
  readonly json = signal<unknown>({});
  readonly interactive = signal(false);
  readonly jsonLabel = signal<string | undefined>(undefined);
  readonly images: ImageLightboxItem[] = [];
  readonly fileLinks = vi.fn();
}

let dom: ReturnType<typeof installDialogDom>;
let fixture: ComponentFixture<Page>;
let page: Page;
const writeText = vi.fn(async (_text: string) => undefined);

const view = () => fixture.nativeElement.querySelector("app-markdown-view") as HTMLElement;
const json = () => fixture.nativeElement.querySelector("app-json-view") as HTMLElement;

async function settle() {
  await fixture.whenStable();
  await vi.dynamicImportSettled();
  await fixture.whenStable();
  await dom.completeFrames();
}

async function show(source: string, options: MarkdownRenderOptions = {}) {
  page.options.set(options);
  page.source.set(source);
  await settle();
}

async function until(assertion: () => void) {
  await vi.waitFor(async () => {
    await settle();
    assertion();
  });
}

function start(providers: ReturnType<typeof provideContentViews>[] = []) {
  TestBed.configureTestingModule({ providers });
  fixture = TestBed.createComponent(Page);
  page = fixture.componentInstance;
  document.body.append(fixture.nativeElement);
}

beforeEach(() => {
  dom = installDialogDom();
  writeText.mockClear();
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
});

afterEach(() => {
  vi.restoreAllMocks();
  dom.restore();
});

describe("unsafe text", () => {
  // Everything here has to be gone from the page the user sees, not only from a string.
  const HOSTILE = [
    '<img src=x onerror="window.hacked = true">',
    "<script>window.hacked = true</script>",
    '<svg onload="window.hacked = true"><script>window.hacked = true</script></svg>',
    '<iframe srcdoc="<script>parent.hacked = true</script>"></iframe>',
    '<iframe src="javascript:parent.hacked = true"></iframe>',
    '<object data="data:text/html,<script>parent.hacked = true</script>"></object>',
    '<form action="https://evil.example"><input name=password><button>Go</button></form>',
    '<style>body { display: none }</style><link rel="stylesheet" href="https://evil.example/a.css">',
    '<base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example">',
    '<a href="javascript:window.hacked = true">raw</a>',
    '<div style="position:fixed;inset:0" onclick="window.hacked = true">cover</div>',
    '<math><mtext></form><form><mglyph><style></math><img src=x onerror="window.hacked = true">',
    "[script](javascript:window.hacked=true) [mixed](JaVaScRiPt:window.hacked=true)",
    "[tab](java\tscript:window.hacked=true) [encoded](javascript&#58;window.hacked=true)",
    "[data](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==) [vb](vbscript:msgbox)",
    '![image](javascript:window.hacked=true) ![quote](https://e.example/a.png"onerror="x)',
    '```html\n<img src=x onerror="window.hacked = true">\n```',
    '```"><img src=x onerror="window.hacked = true">\ntext\n```',
    '| <img src=x onerror="window.hacked = true"> | b |\n| --- | --- |\n| <script>1</script> | [c](javascript:1) |',
    "[ok](https://example.com/docs)",
  ].join("\n\n");

  function expectClean(root: HTMLElement) {
    expect(
      root.querySelector(
        "script, style, iframe, object, embed, form, base, meta, link, math, [srcdoc], [formaction]",
      ),
    ).toBeNull();
    // The buttons of the renderer are the only controls.
    expect(root.querySelector("input:not([type=checkbox]), textarea, select")).toBeNull();
    for (const element of root.querySelectorAll("*")) {
      for (const { name, value } of element.attributes) {
        expect(name, element.outerHTML).not.toMatch(/^on/u);
        if (["href", "src", "xlink:href", "action"].includes(name)) {
          // The browser drops spaces and control characters before it reads the scheme.
          expect([...value].filter((char) => char > " ").join("")).not.toMatch(
            /^(?:javascript|vbscript|data:text)/iu,
          );
        }
      }
    }
    expect(Reflect.get(window, "hacked")).toBeUndefined();
  }

  it.each([
    ["message", {}],
    ["message", { tableInteractions: "enabled", interactiveImages: true, remoteImages: true }],
    ["message", { codeBlockInteraction: "interactive", linkFavicons: true, progressBars: true }],
    ["document", { remoteImages: true, fileLinks: true, documentFileLinks: true }],
  ] as const)("stays out of a %s with %o", async (variant, options) => {
    start([provideContentViews()]);
    page.variant.set(variant);
    await show(HOSTILE, options);
    expectClean(view());
    const links = [...view().querySelectorAll("a")].map((link) => link.getAttribute("href"));
    expect(links).toContain("https://example.com/docs");
    // What was removed as HTML is still there to read in the code block.
    expect(view().querySelector("pre code")?.textContent).toContain("<img src=x");
  });

  it("stays out of an enlarged table", async () => {
    start([provideContentViews()]);
    await show(HOSTILE, { tableInteractions: "enabled" });
    view().querySelector<HTMLButtonElement>(".markdown-table__expand")!.click();
    await until(() => expect(document.querySelector(".markdown-table-dialog table")).toBeTruthy());
    expectClean(view().querySelector<HTMLElement>("app-markdown-table-dialog dialog table")!);
  });

  it("stays out of JSON, plain and as a tree", async () => {
    start();
    const value = {
      "<img src=x onerror=hacked()>": "<script>window.hacked = true</script>",
      fence: "```\n<img src=x onerror=hacked()>\n````\n<iframe></iframe>",
    };
    page.json.set(value);
    await settle();
    expectClean(json());
    expect(json().querySelector("img")).toBeNull();
    expect(json().textContent).toContain("<script>window.hacked = true</script>");
    page.interactive.set(true);
    await settle();
    expectClean(json());
    expect(json().querySelector("img, iframe")).toBeNull();
    expect(json().textContent).toContain("<script>");
  });
});

it("renders again when the text changes", async () => {
  start();
  await show("Plain **text**");
  expect(view().querySelector(".chat-text strong")?.textContent).toBe("text");
  page.variant.set("document");
  await show("# Title");
  expect(view().querySelector(".sidebar-markdown h1")?.textContent).toBe("Title");
});

it("copies a code block", async () => {
  start();
  await show("```ts\nconst answer = 42;\n```");
  view().querySelector<HTMLButtonElement>(".code-block-copy")!.click();
  await until(() => expect(writeText).toHaveBeenCalledOnce());
  expect(writeText.mock.calls[0]![0]).toContain("const answer = 42;");
});

it("hands over a clicked picture", async () => {
  start();
  await show("![A chart](data:image/png;base64,cG5n)", { interactiveImages: true });
  view().querySelector<HTMLButtonElement>(".markdown-inline-image-button")!.click();
  expect(page.images).toEqual([{ src: "data:image/png;base64,cG5n", title: "A chart" }]);
});

it("shows JSON as highlighted text or as a tree", async () => {
  start();
  page.json.set({ name: "lobster", count: 2, nested: { deep: [1, 2] } });
  await settle();
  const plain = json().querySelector("pre")!;
  expect(JSON.parse(plain.textContent)).toEqual(page.json());
  expect(plain.getAttribute("role")).toBeNull();
  page.jsonLabel.set("Result");
  fixture.detectChanges();
  expect(plain.getAttribute("role")).toBe("group");
  expect(plain.getAttribute("aria-label")).toBe("Result");
  expect(plain.tabIndex).toBe(0);
  page.interactive.set(true);
  await settle();
  expect(json().querySelector("details")).not.toBeNull();
  expect(json().textContent).toContain("lobster");
});

describe("tables", () => {
  const TABLE = "| Name | Size |\n| --- | --- |\n| Alpha | [1](https://example.com/) |";
  const expand = () => view().querySelector<HTMLButtonElement>(".markdown-table__expand")!;

  it("opens one in a dialog and gives the focus back", async () => {
    start([provideContentViews()]);
    await show(TABLE, { tableInteractions: "enabled" });
    expand().focus();
    expand().click();
    await until(() => expect(openModals()).toHaveLength(1));
    const dialog = view().querySelector<HTMLElement>("app-markdown-table-dialog dialog")!;
    expect(dialog.getAttribute("aria-label")).toBeTruthy();
    expect(dialog.querySelector(".markdown-table-dialog td")?.textContent).toBe("Alpha");
    const close = dialog.querySelector<HTMLButtonElement>("button")!;
    expect(close.getAttribute("aria-label")).toBeTruthy();
    expect(document.activeElement).toBe(close);
    close.click();
    await until(() => expect(view().querySelector("app-markdown-table-dialog")).toBeNull());
    expect(openModals()).toHaveLength(0);
    expect(document.activeElement).toBe(expand());
  });

  it("closes on Escape and when a link in it is followed", async () => {
    start();
    const release = registerViews({
      tableDialog: async () => TestBed.runInInjectionContext(() => createTableDialogView()),
    });
    await show(TABLE, { tableInteractions: "enabled" });
    expand().click();
    await until(() => expect(openModals()).toHaveLength(1));
    view()
      .querySelector("app-markdown-table-dialog dialog")!
      .dispatchEvent(new Event("cancel", { cancelable: true }));
    await until(() => expect(openModals()).toHaveLength(0));
    expand().click();
    await until(() => expect(openModals()).toHaveLength(1));
    const link = view().querySelector<HTMLAnchorElement>("app-markdown-table-dialog a")!;
    link.addEventListener("click", (event) => event.preventDefault());
    link.click();
    await until(() => expect(openModals()).toHaveLength(0));
    release();
  });
});

describe("diagrams", () => {
  const SOURCE = "graph TD\n  A[<b>Start</b>] --> B";
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Flow</title><desc>A to B</desc></svg>';
  const block = () => view().querySelector<HTMLElement>("openclaw-mermaid")!;

  function useRenderer(renderer: MermaidRenderer) {
    return registerViews({
      mermaid: async () => TestBed.runInInjectionContext(() => createMermaidView(renderer)),
    });
  }

  beforeEach(() => {
    vi.stubGlobal(
      "URL",
      class extends URL {
        static override createObjectURL = () => "blob:diagram";
        static override revokeObjectURL = () => undefined;
      },
    );
  });

  it("asks the renderer of the app, which refuses a source that is too large", async () => {
    start([provideContentViews()]);
    const large = `${SOURCE}\n${"%% note\n".repeat(2_600)}`;
    await show(`\`\`\`mermaid\n${large}\n\`\`\``);
    await until(() =>
      expect(block().querySelector("p.status")?.textContent).toBe(t("chat.mermaid.error")),
    );
    expect(block().querySelector("p.status")?.getAttribute("role")).toBe("status");
    expect(block().querySelectorAll("pre.source")).toHaveLength(1);
    expect(block().querySelector("pre.source")?.textContent?.trim()).toBe(large.trim());
    expect(block().querySelector("b, img, .retry")).toBeNull();
    block().querySelector<HTMLButtonElement>("button.copy")!.click();
    await until(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText.mock.calls[0]![0]).toContain("graph TD");
  });

  it("keeps the code block when the renderer cannot be loaded, and tries again", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const load = vi
      .fn<() => Promise<MermaidRenderer>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"))
      .mockResolvedValue({
        renderMermaidSvg: async () => SVG,
        MermaidTransientError: class extends Error {},
      });
    start([provideContentViews({ mermaidRenderer: load })]);
    await show(`\`\`\`mermaid\n${SOURCE}\n\`\`\``);
    const retry = () => block().querySelector<HTMLButtonElement>("button.retry")!;
    await until(() => expect(retry()).toBeTruthy());
    expect(block().querySelector("[role=status]")?.textContent).toBe(
      t("chat.mermaid.rendererError"),
    );
    expect(block().querySelector(".code-block-wrapper code")?.textContent?.trim()).toBe(SOURCE);
    expect(block().querySelector(".code-block-copy")).toBeTruthy();
    expect(document.activeElement).toBe(document.body);

    const first = retry();
    first.focus();
    first.click();
    await until(() => expect(retry()).not.toBe(first));
    expect(document.activeElement).toBe(retry());
    expect(report).toHaveBeenCalledTimes(2);

    retry().click();
    await until(() => expect(block().querySelector(".preview img")).toBeTruthy());
    expect(block().querySelector(".code-block-wrapper, [role=status]")).toBeNull();
    expect(document.activeElement).toBe(block().querySelector("button.copy"));
  });

  it("loads the scripts of the renderer again on request", async () => {
    start();
    const MermaidTransientError = class extends Error {};
    const renderMermaidSvg = vi
      .fn<MermaidRenderer["renderMermaidSvg"]>()
      .mockRejectedValueOnce(new MermaidTransientError())
      .mockResolvedValue(SVG);
    const release = useRenderer({ renderMermaidSvg, MermaidTransientError });
    await show("```mermaid\nflowchart LR\n  Again --> Ready\n```");
    await until(() => expect(block().querySelector("button.retry")).toBeTruthy());
    expect(block().querySelector("p.status")?.textContent).toBe(t("chat.mermaid.rendererError"));
    block().querySelector<HTMLButtonElement>("button.retry")!.click();
    expect(document.activeElement).toBe(block().querySelector("button.copy"));
    await until(() => expect(block().querySelector(".preview img")).toBeTruthy());
    expect(renderMermaidSvg).toHaveBeenCalledTimes(2);
    expect(block().querySelector("button.retry, p.status")).toBeNull();
    release();
  });

  it("keeps the open menu and its focus when the diagram arrives", async () => {
    prepareJsdomForPopovers();
    start();
    const drawing = Promise.withResolvers<string>();
    const release = useRenderer({
      renderMermaidSvg: () => drawing.promise,
      MermaidTransientError: class extends Error {},
    });
    await show("```mermaid\nflowchart LR\n  Pending --> Menu\n```");
    await until(() => expect(block().querySelector("button.copy + button")).toBeTruthy());
    expect(block().querySelector("p.status")?.textContent).toBe(t("chat.mermaid.rendering"));
    block().querySelector<HTMLButtonElement>("button.copy + button")!.click();
    await settle();
    const items = () => [...block().querySelectorAll<HTMLElement>("[role^=menuitem]")];
    const expand = () => items().find((item) => item.textContent?.includes("Expand"))!;
    await until(() => expect(items()).toHaveLength(2));
    expect(expand().getAttribute("aria-disabled")).toBe("true");
    const focused = items()[0]!;
    focused.focus();
    expect(document.activeElement).toBe(focused);

    drawing.resolve(SVG);
    await until(() => expect(block().querySelector(".preview img")).toBeTruthy());
    expect(document.activeElement).toBe(focused);
    expect(expand().getAttribute("aria-disabled")).not.toBe("true");
    release();
  });

  it("describes the picture and the button around it, each diagram with an id of its own", async () => {
    start();
    const release = useRenderer({
      renderMermaidSvg: async () => SVG,
      MermaidTransientError: class extends Error {},
    });
    await show(["One", "Two"].map((name) => `\`\`\`mermaid\n${name}\n\`\`\``).join("\n\n"));
    const previews = () => [...view().querySelectorAll<HTMLElement>("button.preview")];
    await until(() => expect(previews()).toHaveLength(2));
    const ids = previews().map((preview) => {
      const id = preview.getAttribute("aria-describedby")!;
      expect(preview.querySelector("img")!.getAttribute("aria-describedby")).toBe(id);
      expect(preview.querySelector(".description")).toBe(document.getElementById(id));
      return id;
    });
    expect(new Set(ids).size).toBe(2);
    release();
  });

  it("shows a rendered diagram, its source on request and an enlarged view", async () => {
    start();
    const release = useRenderer({
      renderMermaidSvg: async () => SVG,
      MermaidTransientError: class extends Error {},
    });
    await show(`\`\`\`mermaid\n${SOURCE}\n\`\`\``);
    await until(() => expect(block().querySelector(".preview img")).toBeTruthy());
    const preview = () => block().querySelector<HTMLButtonElement>("button.preview");
    expect(preview()!.getAttribute("aria-label")).toContain("Flow");
    expect(document.getElementById(preview()!.getAttribute("aria-describedby")!)?.textContent).toBe(
      "A to B",
    );
    preview()!.click();
    await until(() => expect(block().querySelector("app-image-lightbox-content img")).toBeTruthy());
    expect(openModals()).toHaveLength(1);
    press("Escape");
    block()
      .querySelector("dialog")!
      .dispatchEvent(new Event("cancel", { cancelable: true }));
    await until(() => expect(openModals()).toHaveLength(0));

    // Again, and again before the page has noticed that the viewer has closed.
    preview()!.click();
    await until(() => expect(openModals()).toHaveLength(1));
    const [closed] = openModals();
    press("Escape");
    preview()!.click();
    await until(() => expect(openModals()[0]).not.toBe(closed));
    expect(openModals()).toHaveLength(1);
    press("Escape");
    await until(() => expect(openModals()).toHaveLength(0));

    const choose = async (label: string) => {
      block().querySelector<HTMLButtonElement>("button.copy + button")!.click();
      await settle();
      const item = [...document.querySelectorAll<HTMLElement>("[role^=menuitem]")].find((entry) =>
        entry.textContent?.includes(label),
      );
      expect(item, label).toBeTruthy();
      item!.click();
      await settle();
    };
    await choose("source");
    expect(preview()).toBeNull();
    expect(block().querySelector("pre.source")?.textContent).toContain("graph TD");
    await choose("diagram");
    expect(preview()).not.toBeNull();
    release();
  });
});
