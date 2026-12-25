import { TestBed } from "@angular/core/testing";
import type { FileReaderDraftState } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { eventually } from "../../media/previews/testing/preview-page";
import { editableFile, textFile } from "./testing/detail-page";
import { mountDetailView, stubLayoutObservers } from "./testing/detail-view";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(stubLayoutObservers);
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const MARKDOWN = { path: "README.md", name: "README.md" };
const download = () => vi.fn(async () => null);

it("mounts the editor in the view of the file, below its path and commands", async () => {
  const page = mountDetailView(textFile("one\ntwo", { path: "src/notes.txt", name: "notes.txt" }));
  const section = page.get(".sidebar-content > section.sidebar-file-view--desktop");
  expect(page.query(".sidebar-title")?.textContent).toBe("notes.txt");
  expect(section.querySelector(".sidebar-file-view__path")?.textContent).toBe("src/notes.txt");
  expect(page.query("app-panel-loading-skeleton")).not.toBeNull();
  const editor = await page.editorReady();
  await eventually(() => expect(page.query("app-panel-loading-skeleton")).toBeNull());
  expect(editor.text).toBe("one\ntwo");
  expect(page.get(".file-view__mount").contains(editor.element)).toBe(true);
  expect(page.hasButton("Edit file")).toBe(false);
  expect(page.hasButton("Preview")).toBe(false);
});

it("edits, saves and leaves with the buttons of the bar", async () => {
  const save = vi.fn(async () => ({ ok: true as const, hash: "hash-2" }));
  const drafts: (FileReaderDraftState | null)[] = [];
  const page = mountDetailView(editableFile("before", { save }), {
    onFileDraftChange: (draft: FileReaderDraftState | null) => drafts.push(draft),
  });
  const editor = await page.editorReady();
  page.press("Edit file");
  await eventually(() => expect(editor.editable).toBe(true));
  expect(page.get("section").classList).toContain("sidebar-file-view--editing");
  expect(page.button("Save").disabled).toBe(true);
  editor.type("after");
  TestBed.tick();
  expect(page.button("Save").disabled).toBe(false);
  expect(drafts.at(-1)?.dirty).toBe(true);
  page.press("Save");
  await eventually(() => expect(page.button("Save").disabled).toBe(true));
  expect(save).toHaveBeenCalledWith({ content: "after", expectedHash: "hash-1" });
  page.press("Discard");
  expect(page.hasButton("Discard")).toBe(false);
  expect(page.hasButton("Edit file")).toBe(true);
});

it("offers to reload or overwrite a file that has changed", async () => {
  const save = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, code: "conflict" })
    .mockResolvedValueOnce({ ok: true, hash: "hash-3" });
  const fetchLatest = vi.fn(async () => ({ content: "theirs", hash: "hash-2", editable: true }));
  const page = mountDetailView(editableFile("before", { save, fetchLatest }));
  const editor = await page.editorReady();
  page.press("Edit file");
  await eventually(() => expect(editor.editable).toBe(true));
  editor.type("mine");
  TestBed.tick();
  page.press("Save");
  await eventually(() => expect(page.query(".file-view__save-notice")).not.toBeNull());
  expect(page.get(".file-view__save-notice").getAttribute("role")).toBe("alert");
  expect(page.hasButton("Reload")).toBe(true);
  page.press("Overwrite");
  await eventually(() => expect(page.query(".file-view__save-notice")).toBeNull());
  expect(save).toHaveBeenLastCalledWith({ content: "mine", expectedHash: "hash-2" });
});

it("searches with the field of the bar and gives the focus back", async () => {
  const page = mountDetailView(textFile("alpha\nbeta alpha\ngamma"));
  await page.editorReady();
  const trigger = page.button("File actions");
  trigger.checkVisibility = () => true;
  page.button("More file actions").checkVisibility = () => false;
  trigger.click();
  await page.settle();
  await eventually(() => page.menuItem("Search in file"));
  page.menuItem("Search in file").click();
  await eventually(() => expect(page.query(".file-view__search input")).not.toBeNull());
  const field = page.get<HTMLInputElement>(".file-view__search input");
  await eventually(() => expect(document.activeElement).toBe(field));
  expect(page.button("Next match").disabled).toBe(true);
  field.value = "alpha";
  field.dispatchEvent(new Event("input", { bubbles: true }));
  TestBed.tick();
  expect(page.get(".file-view__search-counter").textContent).toBe("1/2");
  page.press("Next match");
  expect(page.get(".file-view__search-counter").textContent).toBe("2/2");
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await eventually(() => {
    expect(page.query(".file-view__search")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

it("shows a markdown file as a page, and its source at the choice of the reader", async () => {
  const onOpenImage = vi.fn();
  const scrollPorts = new Set<Element>();
  const page = mountDetailView(
    textFile("# Title\n\n![Boat](data:image/png;base64,cG5n)", MARKDOWN),
    {
      onOpenImage,
      onScrollPortRef: (element: HTMLElement) => {
        scrollPorts.add(element);
        return () => scrollPorts.delete(element);
      },
    },
  );
  await eventually(() => expect(page.query("article h1")?.textContent).toBe("Title"));
  const scroll = page.get(".sidebar-file-view__markdown-scroll");
  expect(scrollPorts).toEqual(new Set([scroll, page.get(".sidebar-file-view__markdown")]));
  expect(page.editors).toHaveLength(0);
  expect(page.get(".file-view").hidden).toBe(true);
  const mode = page.button("Reading mode: Preview");
  mode.click();
  await page.settle();
  await eventually(() => page.menuItem("Plain source"));
  page.menuItem("Plain source").click();
  const editor = await page.editorReady();
  expect(editor.highlight).toBe(false);
  expect(page.query("article")).toBeNull();
  expect(scrollPorts.has(scroll)).toBe(false);
  expect(page.hasButton("Reading mode: Plain source")).toBe(true);
});

it("replaces the content with a failed load and shows its source as text", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  let failures = 1;
  const page = mountDetailView(textFile("kept text"), {}, async () => {
    if (failures > 0) {
      failures -= 1;
      throw new Error("Chunk is gone");
    }
  });
  await eventually(() => expect(page.query("app-lazy-view-error")).not.toBeNull());
  expect(page.get("app-lazy-view-error").textContent).toContain("Chunk is gone");
  page.press("View raw text");
  await eventually(() => expect(page.query("pre")?.textContent).toContain("kept text"));
  expect(page.query("app-lazy-view-error")).toBeNull();
});

it("shows an SVG file as an image until its source is wanted", async () => {
  const onOpenImage = vi.fn();
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  const page = mountDetailView(
    editableFile(svg, {}, { path: "a.svg", name: "a.svg", download: download() }),
    { onOpenImage },
  );
  const [image, source] = page.all(".sidebar-svg-file__view");
  expect(image?.hidden).toBe(false);
  expect(source?.hidden).toBe(true);
  expect(image?.querySelector("img")?.src).toBe(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  );
  page.press("Edit file");
  await eventually(() => expect(source?.hidden).toBe(false));
  expect(image?.hidden).toBe(true);
});

it("closes through its owner, and leaves the title to an owner that embeds it", () => {
  const page = mountDetailView(textFile("text"));
  const closed = vi.fn();
  document.body.addEventListener("chat-detail-panel-close", closed, { once: true });
  page.press("Close sidebar");
  expect(closed).toHaveBeenCalledOnce();
  page.set({ embedded: true });
  expect(page.query(".sidebar-header")).toBeNull();
});

it("registers its element with the side panel for as long as it is there", () => {
  const release = vi.fn();
  const registerPanelHost = vi.fn(() => release);
  const page = mountDetailView(textFile("text"), { registerPanelHost });
  expect(registerPanelHost).toHaveBeenCalledExactlyOnceWith(page.element);
  page.fixture.destroy();
  expect(release).toHaveBeenCalledOnce();
});

const phone = { filePresentation: "mobile", embedded: true };

it("has the phone reader edit, search and go back", async () => {
  const onBack = vi.fn();
  const page = mountDetailView(editableFile("alpha\nbeta"), {
    ...phone,
    fileBack: { label: "Files", onBack },
  });
  expect(page.get("section").classList).toContain("sidebar-file-view--mobile");
  expect(page.query(".sidebar-panel-host--mobile-reader")).not.toBeNull();
  expect(page.button("Edit file").disabled).toBe(true);
  const editor = await page.editorReady();
  await eventually(() => expect(page.button("Edit file").disabled).toBe(false));
  page.press("Files");
  expect(onBack).toHaveBeenCalledOnce();

  page.press("Search in file");
  const field = await vi.waitFor(() => page.get<HTMLInputElement>("[role=search] input"));
  await eventually(() => expect(document.activeElement).toBe(field));
  expect(page.query(".sidebar-file-mobile__counter")).toBeNull();
  field.value = "beta";
  field.dispatchEvent(new Event("input", { bubbles: true }));
  TestBed.tick();
  expect(page.get(".sidebar-file-mobile__counter").textContent).toBe("1/1");
  field.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true }),
  );
  TestBed.tick();
  expect(page.query("[role=search]")).not.toBeNull();
  page
    .button("Close")
    .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await eventually(() => {
    expect(page.query("[role=search]")).toBeNull();
    expect(document.activeElement).toBe(page.button("Search in file"));
  });

  page.press("Edit file");
  await eventually(() => expect(page.hasButton("Discard")).toBe(true));
  expect(page.button("Save").disabled).toBe(true);
  editor.type("changed");
  TestBed.tick();
  expect(page.button("Save").disabled).toBe(false);
});

it("switches the phone reader between the page and its source", async () => {
  const page = mountDetailView(textFile("# Title", MARKDOWN), phone);
  await eventually(() => expect(page.query("article h1")).not.toBeNull());
  page.press("Source");
  const editor = await page.editorReady();
  expect(editor.text).toBe("# Title");
  expect(page.query(".sidebar-file-mobile__mode--source")).not.toBeNull();
  page.press("Preview");
  await eventually(() => expect(page.query("article h1")).not.toBeNull());
});
