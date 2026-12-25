import { TestBed } from "@angular/core/testing";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import { setFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import type {
  ChatDetailPanelContent,
  SidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { eventually, previewOwner } from "../../media/previews/testing/preview-page";
import type { DetailPanelProps } from "./detail-panel";
import { mobileFileMenu, mobilePreviewToggle } from "./file-actions";
import { hostedAppTab } from "./hosted-app-tab";
import { createImageView, svgFileImage } from "./image-view";
import { createSearchDismissal } from "./search-dismissal";
import { editableFile, mountDetail, textFile } from "./testing/detail-page";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The panel with its rendered markdown, wired as a view does it. */
function mountMarkdown(content: ChatDetailPanelContent, patch: Partial<DetailPanelProps> = {}) {
  const page = mountDetail(content, { filePresentation: "mobile", ...patch });
  const reader = document.createElement("article");
  const { sessionKey, entryId } = page.panel.linkOwner();
  if (sessionKey) {
    reader.dataset["fileSessionKey"] = sessionKey;
  }
  if (entryId) {
    reader.dataset["fileEntryId"] = entryId;
  }
  page.root.append(reader);
  reader.addEventListener("click", (event) => page.panel.click(event));
  reader.addEventListener("keydown", (event) => page.panel.keydown(event));
  const render = () => {
    const markdown = page.panel.markdown()!;
    reader.innerHTML = toSanitizedMarkdownHtml(markdown.content, markdown.options);
  };
  render();
  return { ...page, reader, render };
}

function activate(link: Element | null, action: "click" | "Enter") {
  const event =
    action === "click"
      ? new MouseEvent("click", { bubbles: true, button: 0, cancelable: true })
      : new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  link?.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
}

describe("raw text", () => {
  it("shows the source of a document as one literal code block", async () => {
    const source = ["Intro", "", "```ts", "const x = 1;", "```", "", "**literal after**"].join(
      "\n",
    );
    const page = mountMarkdown({ kind: "markdown", content: "Rendered summary", rawText: source });
    expect(page.panel.title()).toBe("Markdown preview");
    expect(page.panel.canShowRawText()).toBe(true);
    page.panel.showRawText();
    page.render();
    expect(page.panel.title()).toBe("Source");
    expect(page.panel.showingRawText()).toBe(true);
    expect(page.panel.canShowRawText()).toBe(false);
    expect(page.reader.querySelectorAll("pre code")).toHaveLength(1);
    expect(page.reader.querySelector("pre code")?.textContent).toBe(`${source}\n`);
    expect(page.reader.querySelector("strong")).toBeNull();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    page.reader.querySelector<HTMLButtonElement>(".code-block-copy")!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(source));

    page.update({ content: { kind: "markdown", content: "## Fresh preview" } });
    page.render();
    expect(page.panel.showingRawText()).toBe(false);
    expect(page.reader.querySelector("h2")?.textContent).toBe("Fresh preview");
  });

  it("returns to the file when a link points at one of its lines", async () => {
    const content = textFile("one\ntwo");
    const page = mountDetail(content);
    await page.editorReady();
    page.panel.showRawText();
    expect(page.panel.content()?.kind).toBe("markdown");
    page.update({ fileNavigation: { line: 2 } });
    expect(page.panel.content()).toBe(content);
    const editor = await page.editorReady();
    await eventually(() => expect(editor.scrolledTo).toEqual([2]));
  });

  it("is not offered for content without a source", () => {
    const page = mountDetail({ kind: "image", title: "Chart", src: "data:image/png;base64,cG5n" });
    expect(page.panel.canShowRawText()).toBe(false);
    page.panel.showRawText();
    expect(page.panel.content()?.kind).toBe("image");
  });
});

describe("links in rendered markdown", () => {
  it.each([undefined, "agent:research:report"])(
    "opens workspace files of the session %s",
    (sessionKey) => {
      const onOpenWorkspaceFile = vi.fn();
      const page = mountMarkdown(
        {
          kind: "markdown",
          content: "See `ui/src/pages/chat/chat-view.ts:362`",
          fileLinkSessionKey: sessionKey,
        },
        { onOpenWorkspaceFile },
      );
      page.reader.querySelector<HTMLAnchorElement>("a.markdown-file-link")!.click();
      expect(onOpenWorkspaceFile).toHaveBeenCalledWith({
        path: "ui/src/pages/chat/chat-view.ts",
        line: 362,
        ...(sessionKey ? { sessionKey } : {}),
      });
    },
  );

  it("opens a file link with Enter once", () => {
    const onOpenWorkspaceFile = vi.fn();
    const page = mountMarkdown(
      { kind: "markdown", content: "See `ui/src/pages/chat/chat-view.ts:362`" },
      { onOpenWorkspaceFile },
    );
    activate(page.reader.querySelector("a.markdown-file-link"), "Enter");
    expect(onOpenWorkspaceFile).toHaveBeenCalledOnce();
    expect(onOpenWorkspaceFile).toHaveBeenCalledWith({
      path: "ui/src/pages/chat/chat-view.ts",
      line: 362,
    });
  });

  it("resolves a relative link next to the document, and only for a session file", () => {
    const onOpenWorkspaceFile = vi.fn();
    const document = textFile("[Guide](guide.md)", {
      name: "index.md",
      path: "docs/index.md",
      sessionFileSource: { sessionKey: "agent:main:main", path: "docs/index.md" },
    });
    const page = mountMarkdown(document, { onOpenWorkspaceFile });
    page.reader.querySelector<HTMLAnchorElement>("[data-file-path]")!.click();
    expect(onOpenWorkspaceFile).toHaveBeenCalledWith(
      expect.objectContaining({ documentRelative: true, relativeTo: document }),
    );
    onOpenWorkspaceFile.mockClear();
    const unmanaged = mountMarkdown(
      textFile("[Guide](guide.md)", { name: "index.md", path: "docs/index.md" }),
      { onOpenWorkspaceFile },
    );
    unmanaged.reader.querySelector<HTMLAnchorElement>("[data-file-path]")!.click();
    expect(onOpenWorkspaceFile).toHaveBeenCalledWith({ path: "guide.md", line: null });
  });

  it("opens session links and keeps the file open that was used", () => {
    const onOpenSessionLink = vi.fn();
    const onFileInteraction = vi.fn();
    const sessionKey = "agent:roboclaw:dashboard:2b3c4d5e-2222-4333-8444-555566667777";
    const content = textFile(`Open \`${sessionKey}\``, { name: "a.md", path: "a.md" });
    const page = mountMarkdown(content, { onOpenSessionLink, onFileInteraction });
    const link = page.reader.querySelector("a.markdown-session-link");
    link?.setAttribute("href", "/chat/roboclaw/2b3c4d5e");
    activate(link, "click");
    expect(onOpenSessionLink).toHaveBeenCalledWith({ sessionKey, agentId: "roboclaw" });
    expect(onFileInteraction).toHaveBeenCalledWith(content, "link");
  });

  it.each(["click", "Enter"] as const)(
    "follows a session address inside the app with %s",
    (action) => {
      const onOpenSessionLink = vi.fn();
      const uuid = "12345678-90ab-cdef-1234-567890abcdef";
      const href = `${window.location.origin}/control/dashboard/main/~key/${uuid}`;
      const page = mountMarkdown(
        { kind: "markdown", content: `[Open session](${href})` },
        { onOpenSessionLink, basePath: "/control" },
      );
      activate(page.reader.querySelector(`a[href^="${window.location.origin}"]`), action);
      expect(onOpenSessionLink).toHaveBeenCalledWith({
        namespace: "dashboard",
        pathname: `/control/dashboard/main/~key/${uuid}`,
      });
    },
  );

  it("makes images active only when the owner can open them", () => {
    const content = {
      kind: "markdown",
      content: "![Preview](data:image/png;base64,cG5n)",
    } satisfies SidebarContent;
    const onOpenImage = vi.fn();
    const page = mountMarkdown(content, { onOpenImage });
    page.reader.querySelector<HTMLButtonElement>(".markdown-inline-image-button")?.click();
    expect(onOpenImage).toHaveBeenCalledWith({
      src: "data:image/png;base64,cG5n",
      title: "Preview",
    });
    expect(mountMarkdown(content).reader.querySelector(".markdown-inline-image-button")).toBeNull();
  });

  it("removes scripts and remote images from a markdown file", () => {
    const page = mountMarkdown(
      textFile(
        [
          "![Remote image](https://example.com/preview.png)",
          '<script>alert(1)</script><img src="x" onerror="alert(1)">',
          "[Unsafe link](javascript:alert(1))",
        ].join("\n\n"),
        { name: "large.md", path: "large.md", mimeType: "text/markdown" },
      ),
    );
    expect(page.reader.querySelector('img[src="https://example.com/preview.png"]')).toBeNull();
    expect(page.reader.querySelector('a[href="https://example.com/preview.png"]')).not.toBeNull();
    expect(page.reader.querySelector('script, [onerror], [href^="javascript:"]')).toBeNull();
  });
});

describe("copying from a file", () => {
  const copyFailure = "Couldn’t copy. Try again.";
  const example = () =>
    textFile("const answer = 42;", { path: "src/example.ts", name: "example.ts" });
  const action = (page: ReturnType<typeof mountDetail>, id: string) =>
    mobileFileMenu(page.panel).find((entry) => entry.id === id)!;

  function denyClipboard() {
    const writeText = vi.fn().mockRejectedValue(new DOMException("Clipboard access denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const previous = Object.getOwnPropertyDescriptor(document, "execCommand");
    Object.defineProperty(document, "execCommand", { configurable: true, value: () => false });
    onTestFinished(() => {
      if (previous) {
        Object.defineProperty(document, "execCommand", previous);
      } else {
        Reflect.deleteProperty(document, "execCommand");
      }
    });
    return writeText;
  }

  it("ignores an older copy that succeeds after a failed retry", async () => {
    const writeText = denyClipboard();
    const first = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(first.promise);
    const page = mountDetail(example());
    page.panel.copyFile("path");
    page.panel.copyFile("path");
    await eventually(() => expect(action(page, "path").label).toBe(copyFailure));
    first.resolve();
    await first.promise;
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(action(page, "path").feedback).toBe("failed");
  });

  it("clears the feedback of path and contents separately", async () => {
    vi.useFakeTimers();
    denyClipboard();
    const page = mountDetail(example());
    page.panel.copyFile("path");
    await vi.advanceTimersByTimeAsync(500);
    page.panel.copyFile("contents");
    await vi.advanceTimersByTimeAsync(0);
    expect(action(page, "path").label).toBe(copyFailure);
    expect(action(page, "contents").label).toBe(copyFailure);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(action(page, "path").label).toBe("Copy path");
    expect(action(page, "contents").label).toBe(copyFailure);
    await vi.advanceTimersByTimeAsync(500);
    expect(action(page, "contents").label).toBe("Copy file contents");
  });

  it.each(["selection", "close"])("reports nothing after %s changed the owner", async (change) => {
    const pending = Promise.withResolvers<void>();
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(() => pending.promise) } });
    const page = mountDetail(example());
    page.panel.copyFile("contents");
    if (change === "selection") {
      page.update({ content: textFile("const next = true;", { name: "next.ts" }) });
    } else {
      page.close();
    }
    pending.resolve();
    await pending.promise;
    await Promise.resolve();
    await Promise.resolve();
    expect(page.panel.copy.feedback()).toEqual({});
  });

  it("copies the edited text with the keyboard, but not from a text field", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const onFileInteraction = vi.fn();
    const content = editableFile("saved");
    const page = mountDetail(content, { onFileInteraction });
    await page.beginEdit("edited");
    page.root.addEventListener("keydown", (event) => page.panel.keydown(event));
    const press = (target: Element) => {
      const event = new KeyboardEvent("keydown", {
        key: "C",
        shiftKey: true,
        metaKey: true,
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press(page.searchInput)).toBe(false);
    expect(press(page.root)).toBe(true);
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith("edited"));
    expect(writeText).toHaveBeenCalledOnce();
    expect(onFileInteraction).toHaveBeenLastCalledWith(content, "copy");
  });
});

describe("images", () => {
  it.each([
    { name: "diagram.svg", mimeType: "image/svg+xml" },
    { name: "diagram.SVG", mimeType: "text/plain" },
    { name: "diagram.svg", mimeType: undefined },
  ])("shows $name ($mimeType) as an image, never as markup", ({ name, mimeType }) => {
    const source = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>';
    const file = textFile(source, { name, path: name, mimeType });
    const page = mountDetail(file);
    expect(page.panel.view().kind).toBe("svg-file");
    expect(page.panel.presentation.readingMode()).toBe("preview");
    expect(svgFileImage(file, page.panel.edit.text())).toMatchObject({
      kind: "image",
      title: name,
      mimeType: "image/svg+xml",
      src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`,
    });
  });

  it("opens an image through the shared callback while its panel is shown", async () => {
    const { injector } = previewOwner();
    const onOpenImage = vi.fn();
    const src = "data:image/png;base64,cG5n";
    let active = false;
    const view = createImageView(
      () => ({
        content: { kind: "image", title: "Artifact preview", src },
        active,
        onOpenImage,
      }),
      { injector },
    );
    await view.expand();
    expect(onOpenImage).not.toHaveBeenCalled();
    active = true;
    await view.expand();
    expect(onOpenImage).toHaveBeenCalledWith({ src, title: "Artifact preview" });
  });
});

describe("HTML files", () => {
  const preview = (page: ReturnType<typeof mountDetail>) => page.panel.htmlSource()?.html;

  it("start as a preview and open as source at a line", async () => {
    const first = textFile("<h1>First</h1>", { path: "first.html", name: "first.html" });
    const page = mountDetail(first);
    const { htmlPreview, presentation } = page.panel;
    expect(preview(page)).toBe("<h1>First</h1>");
    expect(htmlPreview.showing()).toBe(true);
    page.toolbar.htmlToggle()!.run();
    expect(htmlPreview.showing()).toBe(false);
    presentation.search.toggle();
    await eventually(() => expect(document.activeElement).toBe(page.searchInput));
    page.searchInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await eventually(() => expect(document.activeElement).toBe(page.searchToggle));
    expect(htmlPreview.showing()).toBe(false);
    page.toolbar.htmlToggle()!.run();
    expect(htmlPreview.showing()).toBe(true);
    page.update({
      content: textFile("<h1>Next</h1>", { path: "next.html", name: "next.html" }),
    });
    expect(preview(page)).toBe("<h1>Next</h1>");
    page.update({ fileNavigation: { line: 1 } });
    expect(htmlPreview.showing()).toBe(false);
    page.panel.toggleHtmlSource();
    expect(htmlPreview.showing()).toBe(true);
    expect(preview(page)).toBe("<h1>Next</h1>");
  });

  it("preview a kept edit, and show its source at a line", async () => {
    const content = editableFile("<h1>Saved</h1>", {}, { path: "draft.html", name: "draft.html" });
    setFileDraft(content, { content: "<h1>Draft</h1>", expectedHash: "hash-1" });
    const page = mountDetail(content);
    expect(preview(page)).toBe("<h1>Draft</h1>");
    page.update({ content: { ...content, line: 1 } });
    expect(page.panel.htmlPreview.showing()).toBe(false);
    expect((await page.editorReady()).text).toBe("<h1>Draft</h1>");
  });

  it("show the preview again after search and discard", async () => {
    const content = editableFile("<h1>Saved</h1>", {}, { path: "page.html", name: "page.html" });
    const page = mountDetail(content);
    const { htmlPreview, presentation, edit } = page.panel;
    presentation.search.toggle();
    expect(htmlPreview.showing()).toBe(false);
    presentation.search.close("close");
    expect(htmlPreview.showing()).toBe(true);
    await page.beginEdit("<h1>Edited</h1>");
    expect(htmlPreview.showing()).toBe(false);
    htmlPreview.showPreview();
    expect(preview(page)).toBe("<h1>Edited</h1>");
    edit.discard();
    expect(htmlPreview.showing()).toBe(true);
    expect(preview(page)).toBe("<h1>Saved</h1>");
  });
});

describe("the phone reader", () => {
  it("switches one file between preview and source", () => {
    const page = mountDetail(textFile("# Title", { name: "a.md", path: "a.md" }), {
      filePresentation: "mobile",
    });
    const toggle = () => mobilePreviewToggle(page.panel);
    expect(toggle()?.id).toBe("source");
    expect(mobileFileMenu(page.panel).map(({ id }) => id)).toEqual(["contents", "path"]);
    toggle()!.run();
    expect(page.panel.presentation.readingMode()).toBe("highlighted");
    expect(toggle()?.id).toBe("preview");
    const reveal = vi.fn();
    const menu = mobileFileMenu(page.panel, reveal);
    expect(menu.map(({ id }) => id)).toEqual(["contents", "path", "reveal", "wrap"]);
    menu[2]!.run();
    expect(reveal).toHaveBeenCalledWith("a.md");
    page.update({ content: textFile("plain") });
    expect(toggle()).toBeNull();
  });

  it("closes the search when something else is pressed", () => {
    const page = mountDetail(textFile("text"), { filePresentation: "mobile" });
    const { injector } = previewOwner();
    const controls = document.createElement("div");
    const searchBar = document.createElement("div");
    controls.append(searchBar);
    page.root.append(controls);
    controls.checkVisibility = () => true;
    createSearchDismissal(
      page.panel,
      { controls: () => controls, searchBar: () => searchBar, active: () => true },
      { injector },
    );
    const { search } = page.panel.presentation;
    search.toggle();
    TestBed.tick();
    const press = (target: Element) =>
      target.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    press(searchBar);
    expect(search.open()).toBe(true);
    press(document.body);
    expect(search.open()).toBe(false);
  });
});

it("names the hosted app of the panel for a tab", () => {
  const view = document.createElement("div") as never;
  const icons = [{ src: "data:image/png;base64,cG5n" }];
  expect(
    hostedAppTab({
      kind: "mcp-app-preview",
      title: "Excalidraw",
      view,
      appIdentity: { label: "Excalidraw", icons },
    }),
  ).toEqual({
    id: "mcp-app",
    label: "Excalidraw",
    identity: { label: "Excalidraw", icons },
  });
  expect(hostedAppTab({ kind: "mcp-app-preview", title: "Second App", view })).toMatchObject({
    label: "Second App",
    identity: undefined,
  });
  expect(hostedAppTab({ kind: "markdown", content: "Ordinary content" })).toBeNull();
});
