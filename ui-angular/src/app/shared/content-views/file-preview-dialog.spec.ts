import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nService } from "../../core/i18n/i18n.service";
import { button, installDialogDom, press } from "../dialogs/testing/dialog-dom";
import {
  FilePreviewDialog,
  type FilePreviewFile,
  type FilePreviewStatus,
} from "./file-preview-dialog";

// The cases of ui/src/components/file-preview-modal.test.ts.

const FILES: readonly FilePreviewFile[] = [
  { path: "templates/digest.md", size: "2.1 KB", contents: "Morning digest template" },
  { path: "filters/auto-senders.txt", size: "418 B", contents: "noreply@example.com" },
];

@Component({
  imports: [FilePreviewDialog],
  template: `
    @if (open()) {
      <openclaw-file-preview-modal
        contextLabel="in morning-catchup"
        [files]="files()"
        [directories]="directories()"
        [layout]="layout()"
        [listStatus]="listStatus()"
        [fileStatus]="fileStatus()"
        [(activePath)]="activePath"
        [(query)]="query"
        (closeRequest)="closed()"
        (retry)="retried()"
      />
    }
  `,
})
class Page {
  readonly open = signal(true);
  readonly files = signal(FILES);
  readonly directories = signal<readonly string[]>([]);
  readonly layout = signal<"files" | "document">("files");
  readonly activePath = signal(FILES[0]!.path);
  readonly query = signal("");
  readonly listStatus = signal<FilePreviewStatus>({});
  readonly fileStatus = signal<FilePreviewStatus>({});
  readonly closed = vi.fn();
  readonly retried = vi.fn();
}

let dom: ReturnType<typeof installDialogDom>;
let fixture: ComponentFixture<Page>;
let page: Page;

async function settle() {
  await fixture.whenStable();
  await vi.dynamicImportSettled();
  await fixture.whenStable();
  await dom.completeFrames();
}

async function show(change: (page: Page) => void = () => undefined) {
  fixture = TestBed.createComponent(Page);
  page = fixture.componentInstance;
  change(page);
  document.body.append(fixture.nativeElement);
  await settle();
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(`openclaw-file-preview-modal ${selector}`);
  if (!found) {
    throw new Error(`There is no ${selector}.`);
  }
  return found;
}

const all = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(`openclaw-file-preview-modal ${selector}`),
];
const search = () => find<HTMLInputElement>("input");
const scroller = () => find("[role=region]");

beforeEach(() => {
  dom = installDialogDom();
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
    if (typeof options === "object") {
      this.scrollTop = options.top ?? this.scrollTop;
      this.scrollLeft = options.left ?? this.scrollLeft;
    }
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  dom.restore();
});

it("searches names and contents, chooses and closes", async () => {
  await show();
  expect(find("dialog").getAttribute("aria-label")).toBe("Support files");
  expect(document.activeElement).toBe(search());
  expect(find(".count").textContent).toBe("2 files");
  expect(all("cds-tag").map((tag) => tag.textContent?.trim())).toEqual([
    "Markdown",
    "2.1 KB",
    "read-only",
    "in morning-catchup",
  ]);

  all(".item")[1]!.click();
  await settle();
  expect(page.activePath()).toBe("filters/auto-senders.txt");
  expect(scroller().textContent).toContain("noreply@example.com");
  expect(document.activeElement).toBe(search());

  search().value = "MORNING";
  search().dispatchEvent(new InputEvent("input", { bubbles: true }));
  await settle();
  expect(page.query()).toBe("MORNING");
  expect(all(".item").map((item) => item.dataset["path"])).toEqual(["templates/digest.md"]);
  expect(find(".count").textContent).toBe("1/2 files");
  expect(scroller().textContent).toContain("Morning digest template");

  press("Escape", search());
  find("dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
  expect(page.closed).toHaveBeenCalledOnce();
  expect(page.query()).toBe("MORNING");
  find("footer cds-button").click();
  expect(page.closed).toHaveBeenCalledTimes(2);
});

it("does not let a click in the list take the focus from the search field", async () => {
  await show();
  const pointer = new PointerEvent("pointerdown", { bubbles: true, cancelable: true });
  const mouse = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  all(".item")[1]!.dispatchEvent(pointer);
  all(".item")[1]!.dispatchEvent(mouse);
  expect(mouse.defaultPrevented).toBe(true);
});

it.each(["files", "document"] as const)("follows the active path as %s", async (layout) => {
  await show((next) => next.layout.set(layout));
  page.activePath.set("filters/auto-senders.txt");
  await settle();
  expect(scroller().textContent).toContain("noreply@example.com");
  expect(document.activeElement).toBe(layout === "files" ? search() : find(".item.active"));
});

it("keeps the arrow keys from the page, also when nothing matches", async () => {
  await show((next) => next.query.set("missing"));
  const outside = vi.fn();
  document.addEventListener("keydown", outside);
  expect(press("ArrowDown", search()).defaultPrevented).toBe(true);
  document.removeEventListener("keydown", outside);
  expect(outside).not.toHaveBeenCalled();
  expect(find(".nothing").textContent).toBeTruthy();

  page.query.set("");
  await settle();
  press("ArrowDown", search());
  expect(page.activePath()).toBe("filters/auto-senders.txt");
  await settle();
  press("ArrowUp", search());
  expect(page.activePath()).toBe("templates/digest.md");
});

it("splits large files without changing them, and starts each at the top", async () => {
  const files = ["first", "second"].map((name) => ({
    path: `${name}.ts`,
    size: "5 KB",
    contents: Array.from({ length: 500 }, (_, index) => `${name}-${index}`).join("\n"),
  }));
  await show((next) => {
    next.files.set(files);
    next.activePath.set("first.ts");
  });
  const text = () => all(".code-chunk").map((chunk) => chunk.textContent);
  expect(text().length).toBeGreaterThan(1);
  expect(text().join("\n")).toBe(files[0]!.contents);
  scroller().scrollTop = 2200;
  scroller().scrollLeft = 40;
  page.activePath.set("second.ts");
  await settle();
  expect(scroller()).toMatchObject({ scrollTop: 0, scrollLeft: 0 });
  expect(text().join("\n")).toBe(files[1]!.contents);
  scroller().scrollTop = 320;
  page.files.set([files[0]!, { ...files[1]!, contents: `${files[1]!.contents}\nmore` }]);
  await settle();
  expect(scroller().scrollTop).toBe(0);
});

it.each(["files", "document"] as const)(
  "keeps content and scroll position when another file finishes loading: %s",
  async (layout) => {
    await show((next) => next.layout.set(layout));
    const body = scroller();
    const content = body.querySelector("p, .code-chunk")!;
    body.scrollTop = 240;
    page.files.set([{ ...FILES[0]! }, { ...FILES[1]!, contents: "New contents" }]);
    await settle();
    expect(scroller()).toBe(body);
    expect(content.isConnected).toBe(true);
    expect(body.scrollTop).toBe(240);
  },
);

describe("document", () => {
  const files: readonly FilePreviewFile[] = [
    {
      path: "SKILL.md",
      size: "1 KB",
      contents:
        "---\nname: guide\n---\n# Guide\n\nSee [the notes](notes/a.md) and [web](https://example.com/).",
    },
    { path: "hidden/a.md", size: "1 KB", contents: "Hidden notes" },
    { path: "notes/a.md", size: "1 KB", contents: "Visible [guide](../SKILL.md#start)" },
  ];
  const showTree = () =>
    show((next) => {
      next.layout.set("document");
      next.files.set(files);
      next.activePath.set("SKILL.md");
      next.directories.set(["empty"]);
    });

  it("shows a tree whose closed folders the arrow keys skip", async () => {
    await showTree();
    const folders = all("details");
    expect(folders.map((folder) => folder.querySelector("summary")?.textContent?.trim())).toEqual([
      "empty",
      "hidden",
      "notes",
    ]);
    expect(scroller().textContent).not.toContain("name: guide");
    expect(document.activeElement).toBe(find(".item.active"));
    folders[1]!.removeAttribute("open");
    press("ArrowDown", find(".item.active"));
    expect(page.activePath()).toBe("notes/a.md");
    await settle();
    expect(document.activeElement?.getAttribute("data-path")).toBe("notes/a.md");
  });

  it("follows relative links to its files only", async () => {
    await showTree();
    const follow = (selector: string) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      const cancel = (last: Event) => last.preventDefault();
      const seen = vi.fn(() => event.defaultPrevented);
      window.addEventListener("click", seen, { once: true });
      window.addEventListener("click", cancel, { once: true });
      scroller().querySelector(selector)!.dispatchEvent(event);
      return seen.mock.results[0]?.value;
    };
    expect(follow('a[href^="https"]')).toBe(false);
    expect(page.activePath()).toBe("SKILL.md");
    expect(follow('a[href="notes/a.md"]')).toBe(true);
    expect(page.activePath()).toBe("notes/a.md");
    await settle();
    follow("a");
    expect(page.activePath()).toBe("SKILL.md");
  });

  it.each(["\n", "\r\n"])(
    "keeps the meaning of indented lines after frontmatter (%j)",
    async (eol) => {
      for (const indent of [3, 4, 7]) {
        const contents = [
          "---",
          "title: Guide",
          "---",
          `${" ".repeat(indent)}Example`,
          "",
          "## Next",
        ];
        await show((next) => {
          next.layout.set("document");
          next.files.set([{ path: "guide.md", size: "1 KB", contents: contents.join(eol) }]);
        });
        expect(scroller().querySelector("h2")?.textContent).toBe("Next");
        expect(scroller().querySelector("p")?.textContent).toBe(
          indent === 3 ? "Example" : undefined,
        );
        expect(scroller().querySelector("pre code")?.textContent).toBe(
          indent === 3 ? undefined : `${" ".repeat(indent - 4)}Example\n`,
        );
        fixture.destroy();
      }
    },
  );

  it("removes unsafe HTML and does not load pictures from other hosts", async () => {
    await show((next) => {
      next.layout.set("document");
      next.files.set([
        {
          path: "evil.md",
          size: "1 KB",
          contents:
            "<img src=x onerror=hacked()>\n\n![p](https://evil.example/p.png)\n\n<script>1</script>",
        },
      ]);
    });
    expect(scroller().querySelector("img[src], script, [onerror]")).toBeNull();
  });
});

it("shows loading, a failure with another try, and nothing to show", async () => {
  await show((next) => next.listStatus.set({ loading: true }));
  expect(find(".body").getAttribute("aria-busy")).toBe("true");
  expect(all("app-panel-loading-skeleton")).toHaveLength(2);
  page.listStatus.set({});
  page.fileStatus.set({ error: new Error("Gateway unavailable") });
  await settle();
  expect(find("[role=alert]").textContent).toContain("Gateway unavailable");
  expect(all(".item")).toHaveLength(2);
  button("Retry", find(".detail")).click();
  expect(page.retried).toHaveBeenCalledOnce();
  page.fileStatus.set({});
  page.files.set([]);
  await settle();
  expect(find(".message h2").textContent).toBeTruthy();
  page.files.set([{ path: "big.bin", size: "9 MB", contents: "", message: "Too large." }]);
  await settle();
  expect(scroller().querySelector("[role=status]")?.textContent).toBe("Too large.");
  expect(all("app-copy-button")).toHaveLength(0);
});

it("copies the open file in the language of the user", async () => {
  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  await show();
  const copy = find<HTMLButtonElement>("app-copy-button button");
  expect(copy.getAttribute("aria-label")).toBe(
    TestBed.inject(I18nService).t("filePreview.copyFile"),
  );
  copy.click();
  await settle();
  expect(writeText).toHaveBeenCalledWith("Morning digest template");
});
