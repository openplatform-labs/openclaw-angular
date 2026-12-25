import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { canReloadControlUiDocument } from "@ui/app/document-reload-guard.ts";
import { readFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import type {
  FileReaderDraftState,
  FileSidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubStorage } from "../../../pages/chat/composer-state/testing/composer-page";
import { eventually } from "../../media/previews/testing/preview-page";
import { computeFileMatches } from "./file-search";
import { editableFile, mountDetail, textFile } from "./testing/detail-page";

const WRAP_PREFERENCE = "openclaw.control.fileView.wrap.v1";

afterEach(() => {
  vi.restoreAllMocks();
});

const labels = (actions: readonly { id: string }[]) => actions.map(({ id }) => id);

describe("reading a file", () => {
  it.each(["desktop", "mobile"] as const)(
    "reads and edits an SVG file with a generic type on %s",
    async (filePresentation) => {
      const source = '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="red"/></svg>';
      const saved = source.replace('fill="red"', 'fill="blue"');
      const save = vi.fn(async () => ({ ok: true as const, hash: "saved-svg" }));
      const content = editableFile(
        source,
        { save },
        { name: "diagram.svg", path: "diagram.svg", mimeType: "text/plain" },
      );
      const page = mountDetail(content, { filePresentation });
      if (filePresentation === "mobile") {
        expect(page.panel.view().kind).toBe("file");
        expect((await page.editorReady()).text).toBe(source);
        await page.beginEdit(saved);
        expect(readFileDraft(content)?.content).toBe(saved);
        return;
      }
      const { presentation } = page.panel;
      expect(page.panel.view().kind).toBe("svg-file");
      expect(presentation.readingMode()).toBe("preview");
      expect(page.editors).toHaveLength(0);

      page.update({ fileNavigation: { line: 1 } });
      expect((await page.editorReady()).text).toBe(source);
      expect(presentation.wrap()).toBe(false);
      presentation.search.toggle();
      presentation.search.setQuery("rect");
      expect(presentation.search.matches()).toEqual([1]);
      presentation.setReadingMode("preview");
      expect(presentation.search.open()).toBe(false);

      await page.beginEdit(saved);
      page.close();
      const reopened = mountDetail(content, { filePresentation });
      expect((await reopened.editorReady()).text).toBe(saved);
      await reopened.panel.edit.save();
      expect(readFileDraft(content)).toBeUndefined();
      reopened.panel.edit.discard();
      expect(reopened.panel.presentation.readingMode()).toBe("preview");
      expect(reopened.panel.edit.text()).toBe(saved);
      expect(content.content).toBe(saved);
    },
  );

  it("offers a preview of a markdown file next to its source", async () => {
    const page = mountDetail(
      editableFile(
        "# Title",
        {},
        { name: "large.md", path: "large.md", mimeType: "text/markdown" },
      ),
    );
    const { panel, toolbar } = page;
    expect(panel.presentation.readingMode()).toBe("preview");
    expect(panel.markdown()).toMatchObject({
      content: "# Title",
      options: { mode: "document", remoteImages: false, fileLinks: true },
    });
    expect(toolbar.readingModes().map(({ id, checked }) => [id, checked])).toEqual([
      ["preview", true],
      ["highlighted", false],
      ["plain", false],
    ]);
    expect(toolbar.highlight()).toBeNull();
    expect(toolbar.wrap().disabled).toBe(true);
    expect(page.editors).toHaveLength(0);

    toolbar.readingModes()[2]!.run();
    const editor = await page.editorReady();
    expect(editor.text).toBe("# Title");
    expect(editor.highlight).toBe(false);
    toolbar.readingModes()[0]!.run();
    expect(panel.presentation.readingMode()).toBe("preview");
  });

  it("switches highlighting without replacing the editor or its undo history", async () => {
    const page = mountDetail(
      editableFile("const answer = 42;", {}, { name: "answer.ts", path: "answer.ts" }),
    );
    const editor = await page.editorReady();
    expect(editor.highlight).toBe(true);
    page.toolbar.highlight()!.run();
    TestBed.tick();
    expect(editor.highlight).toBe(false);
    page.toolbar.highlight()!.run();
    TestBed.tick();
    expect(editor.highlight).toBe(true);
    await page.beginEdit("changed");
    editor.undo();
    expect(editor.text).toBe("const answer = 42;");
    expect(readFileDraft(page.panel.content() as FileSidebarContent)).toBeUndefined();
    expect(page.editors).toEqual([editor]);
  });

  it("keeps the desktop wrap setting to each document", () => {
    stubStorage();
    localStorage.setItem(WRAP_PREFERENCE, "true");
    const first = mountDetail(textFile("first"), { filePresentation: "desktop" });
    expect(first.panel.presentation.wrap()).toBe(true);
    first.toolbar.wrap().run();
    const second = mountDetail(textFile("second"), { filePresentation: "desktop" });
    expect(second.panel.presentation.wrap()).toBe(true);
    expect(first.panel.presentation.wrap()).toBe(false);
    expect(localStorage.getItem(WRAP_PREFERENCE)).toBe("true");
  });

  it("remembers the wrap setting of the phone reader", async () => {
    stubStorage();
    const page = mountDetail(textFile("text"), { filePresentation: "mobile" });
    const { presentation } = page.panel;
    expect(presentation.wrap()).toBe(false);
    presentation.toggleWrap();
    expect((await page.editorReady()).wrap).toBe(true);
    expect(localStorage.getItem(WRAP_PREFERENCE)).toBe("true");
    expect(
      mountDetail(textFile("other"), { filePresentation: "mobile" }).panel.presentation.wrap(),
    ).toBe(true);
    presentation.toggleWrap();
    expect(localStorage.getItem(WRAP_PREFERENCE)).toBe("false");
  });

  it("leaves the editor alone when other inputs change", async () => {
    const content = editableFile("first\nsecond\nthird", {}, { line: 2 });
    const page = mountDetail(content, { filePresentation: "mobile" });
    const editor = await page.beginEdit("draft first\nsecond\nthird");
    editor.calls.length = 0;
    for (let index = 0; index < 10; index += 1) {
      page.update({ execNode: `node-${index}` });
    }
    expect(editor.calls).toEqual([]);
    expect(editor.hasFocus).toBe(true);
    expect(page.editors).toEqual([editor]);
    expect(readFileDraft(content)?.content).toBe("draft first\nsecond\nthird");
    expect(editor.decorations.targetLine).toBe(2);
    expect(editor.scrolledTo).toEqual([2]);
  });

  it("scrolls to the line of each new link into the same file", async () => {
    const content = textFile("a\nb\nc");
    const page = mountDetail(content, { fileNavigation: { line: 2 } });
    const editor = await page.editorReady();
    await eventually(() => expect(editor.scrolledTo).toEqual([2]));
    page.update({ fileNavigation: { line: 3 } });
    await eventually(() => expect(editor.scrolledTo).toEqual([2, 3]));
    page.update({ execNode: "other" });
    await Promise.resolve();
    expect(editor.scrolledTo).toEqual([2, 3]);
    expect(editor.decorations.targetLine).toBe(3);
  });
});

describe("searching in a file", () => {
  it.each([
    { name: "mixed CRLF first", content: "first\r\nnéedle\rlast\r\nnéedle", editable: false },
    { name: "editable mixed LF first", content: "first\nnéedle\rlast\r\nnéedle", editable: true },
  ])("finds the displayed lines of $name files", async ({ content, editable }) => {
    const page = mountDetail(editable ? editableFile(content) : textFile(content));
    const editor = await page.editorReady();
    const { search } = page.panel.presentation;
    search.toggle();
    // The decomposed form of the letter must find the composed one.
    search.setQuery("e\u0301");
    TestBed.tick();
    expect(editor.decorations).toMatchObject({ matches: [2, 4], currentMatch: 2 });
    search.move(1);
    TestBed.tick();
    expect(editor.decorations.currentMatch).toBe(4);
    search.move(-1);
    TestBed.tick();
    expect(editor.decorations.currentMatch).toBe(2);
    expect(editor.scrolledTo).toEqual([2, 4, 2]);
    expect(readFileDraft(page.panel.content() as FileSidebarContent)).toBeUndefined();
    expect(canReloadControlUiDocument()).toBe(true);
  });

  it("ignores case and an empty query", () => {
    expect(computeFileMatches("Alpha\nbeta\nALPHA", "alpha")).toEqual([1, 3]);
    expect(computeFileMatches("Alpha", "")).toEqual([]);
  });

  it("opens empty with the focus in its input and gives the focus back", async () => {
    const page = mountDetail(textFile('["雪",\n"雪",\n"雪"]'));
    await page.editorReady();
    const { search } = page.panel.presentation;
    const press = (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent("keydown", { key, cancelable: true, bubbles: true, ...init });
      page.searchInput.dispatchEvent(event);
      return event.defaultPrevented;
    };
    for (const close of ["escape", "close", "toggle"] as const) {
      search.toggle();
      await eventually(() => expect(document.activeElement).toBe(page.searchInput));
      expect(search.query()).toBe("");
      search.setQuery("雪");
      expect([search.currentIndex(), search.matches().length]).toEqual([0, 3]);
      expect(press("Enter")).toBe(true);
      expect(search.currentIndex()).toBe(1);
      press("Enter", { shiftKey: true });
      expect(search.currentIndex()).toBe(0);
      search.move(-1);
      expect(search.currentIndex()).toBe(2);
      search.move(1);
      expect(search.currentIndex()).toBe(0);
      // Enter confirms a composition first.
      expect(press("Enter", { isComposing: true })).toBe(false);
      expect(search.currentIndex()).toBe(0);
      if (close === "escape") {
        expect(press("Escape")).toBe(true);
      } else if (close === "close") {
        search.close("close");
      } else {
        search.toggle();
      }
      expect(search.open()).toBe(false);
      await eventually(() => expect(document.activeElement).toBe(page.searchToggle));
    }
  });
});

describe("editing a file", () => {
  it("clears a draft with mixed line endings when the edit is undone", async () => {
    const content = editableFile("first\nsecond\rthird\r\nlast");
    const page = mountDetail(content);
    const editor = await page.beginEdit("xfirst\nsecond\nthird\nlast");
    expect(readFileDraft(content)?.content).toBe("xfirst\nsecond\nthird\nlast");
    expect(page.toolbar.save()?.disabled).toBe(false);
    expect(canReloadControlUiDocument()).toBe(false);
    editor.undo();
    expect(page.toolbar.save()?.disabled).toBe(true);
    expect(readFileDraft(content)).toBeUndefined();
    page.close();
    expect(canReloadControlUiDocument()).toBe(true);
  });

  it("stays in the same editor through editing, saving and leaving", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, hash: "hash-2" });
    const page = mountDetail(editableFile("before", { save }));
    const editor = await page.editorReady();
    expect(editor.editable).toBe(false);
    expect(labels(page.toolbar.menu())).toEqual(["find", "path"]);
    page.toolbar.edit()!.run();
    await eventually(() => expect(editor.editable).toBe(true));
    await eventually(() => expect(editor.hasFocus).toBe(true));
    editor.type("after");
    editor.options.onSave();
    expect(save).toHaveBeenCalledWith({ content: "after", expectedHash: "hash-1" });
    await eventually(() => expect(page.panel.edit.saving()).toBe(false));
    expect(page.panel.edit.dirty()).toBe(false);
    expect(page.panel.edit.savedText()).toBe("after");
    page.toolbar.discard()!.run();
    TestBed.tick();
    expect(editor.editable).toBe(false);
    expect(editor.text).toBe("after");
    expect(page.editors).toEqual([editor]);
  });

  it("saves against the hash of the last save", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, hash: "hash-2" })
      .mockResolvedValueOnce({ ok: true, hash: "hash-3" });
    const page = mountDetail(editableFile("alpha\r\nbeta", { save }));
    const editor = await page.beginEdit("xalpha\nbeta");
    expect(await page.panel.edit.save()).toBe(true);
    editor.type("replacement\nlast");
    expect(await page.panel.edit.save()).toBe(true);
    expect(save.mock.calls.map(([request]) => request)).toEqual([
      { content: "xalpha\r\nbeta", expectedHash: "hash-1" },
      { content: "replacement\r\nlast", expectedHash: "hash-2" },
    ]);
  });

  it("keeps edits made during a save", async () => {
    const saving = Promise.withResolvers<{ ok: true; hash: string }>();
    const save = vi.fn(() => saving.promise);
    let state: FileReaderDraftState | null = null;
    const latest = () => state!;
    const page = mountDetail(editableFile("before", { save }), {
      onFileDraftChange: (next) => {
        state = next;
      },
    });
    const editor = await page.beginEdit("submitted");
    expect(latest().dirty).toBe(true);
    const completion = latest().save();
    TestBed.tick();
    expect(latest().saving).toBe(true);
    expect(latest().discard()).toBe(false);
    editor.type("newer");
    saving.resolve({ ok: true, hash: "hash-2" });
    expect(await completion).toBe(false);
    TestBed.tick();
    expect(page.toolbar.save()?.disabled).toBe(false);
    expect(editor.text).toBe("newer");
    expect(latest().discard()).toBe(true);
    TestBed.tick();
    const retired = latest();
    page.close();
    expect(state).toBeNull();
    expect(retired.discard()).toBe(false);
    expect(await retired.save()).toBe(false);
  });

  it("ends the save of a file that was replaced", async () => {
    const saving = Promise.withResolvers<{ ok: true; hash: string }>();
    const save = vi.fn(() => saving.promise);
    const page = mountDetail(editableFile("before", { save }));
    await page.beginEdit("submitted");
    void page.panel.edit.save();
    expect(page.panel.edit.saving()).toBe(true);
    page.update({ content: editableFile("replacement") });
    expect(page.panel.edit.saving()).toBe(false);
    const editor = await page.beginEdit("replacement draft");
    expect(page.toolbar.save()?.disabled).toBe(false);
    saving.resolve({ ok: true, hash: "hash-2" });
    await saving.promise;
    await Promise.resolve();
    TestBed.tick();
    expect(editor.text).toBe("replacement draft");
    expect(save).toHaveBeenCalledOnce();
    expect(page.toolbar.save()?.disabled).toBe(false);
  });

  it("restores an unsaved draft after the panel was closed", async () => {
    const draftKey = "session-a\0notes.txt";
    const first = mountDetail(editableFile("before", {}, { draftKey }));
    await first.beginEdit("unsaved draft");
    first.close();
    const save = vi.fn().mockResolvedValue({ ok: true, hash: "hash-3" });
    const reopened = mountDetail(editableFile("latest", { hash: "hash-2", save }, { draftKey }));
    const editor = await reopened.editorReady();
    expect(editor.text).toBe("unsaved draft");
    expect(editor.editable).toBe(true);
    expect(reopened.toolbar.save()?.disabled).toBe(false);
    reopened.panel.edit.discard();
    TestBed.tick();
    expect(editor.text).toBe("latest");
    await reopened.beginEdit("new edit");
    await reopened.panel.edit.save();
    expect(save).toHaveBeenCalledWith({ content: "new edit", expectedHash: "hash-2" });
  });

  it("saves a restored draft against the version it was made from", async () => {
    const draftKey = "session-a\0stale.txt";
    const first = mountDetail(editableFile("before", {}, { draftKey }));
    await first.beginEdit("unsaved draft");
    first.close();
    const save = vi.fn().mockResolvedValue({ ok: false, code: "conflict" });
    const reopened = mountDetail(editableFile("latest", { hash: "hash-2", save }, { draftKey }));
    await reopened.editorReady();
    expect(await reopened.panel.edit.save()).toBe(false);
    expect(save).toHaveBeenCalledWith({ content: "unsaved draft", expectedHash: "hash-1" });
    expect(reopened.panel.edit.notice()).toEqual({ kind: "conflict" });
  });

  it("keeps the drafts of the same path in two sessions apart", async () => {
    const edit = { hash: "hash-1", save: vi.fn(), fetchLatest: vi.fn() };
    const ownerFile = (pane: string, content: string) =>
      textFile(content, { edit, draftKey: `gateway-a\0pane-${pane}\0session-a\0shared.txt` });
    const first = mountDetail(ownerFile("left", "session a"));
    await first.beginEdit("session a draft");
    first.close();
    const other = await mountDetail(ownerFile("right", "session b")).editorReady();
    expect(other.text).toBe("session b");
    expect(other.editable).toBe(false);
    const restored = await mountDetail(ownerFile("left", "session a")).editorReady();
    expect(restored.text).toBe("session a draft");
  });

  it.each(["mixed\r\nendings\nnow", "mixed\nendings\r\nnow"])(
    "leaves edit mode when a conflict reload returns the read-only text %j",
    async (latest) => {
      const save = vi.fn().mockResolvedValue({ ok: false, code: "conflict" });
      const fetchLatest = vi
        .fn()
        .mockResolvedValue({ content: latest, hash: "hash-2", editable: false });
      const content = editableFile("before", { save, fetchLatest });
      const page = mountDetail(content);
      const editor = await page.beginEdit("local");
      await page.panel.edit.save();
      expect(page.panel.edit.notice()).toEqual({ kind: "conflict" });
      expect(readFileDraft(content)?.content).toBe("local");
      page.panel.edit.reload();
      await eventually(() => expect(editor.text).toBe(latest));
      await eventually(() => expect(editor.editable).toBe(false));
      expect(page.panel.edit.editing()).toBe(false);
      expect(page.toolbar.edit()).toBeNull();
      expect(readFileDraft(content)).toBeUndefined();
      expect(canReloadControlUiDocument()).toBe(true);
    },
  );

  it("is read-only while a conflict is reloaded", async () => {
    const reloading = Promise.withResolvers<{ content: string; hash: string; editable: boolean }>();
    const fetchLatest = vi.fn(() => reloading.promise);
    const save = vi.fn().mockResolvedValue({ ok: false, code: "conflict" });
    const page = mountDetail(editableFile("before", { save, fetchLatest }));
    const editor = await page.beginEdit("local");
    await page.panel.edit.save();
    page.panel.edit.reload();
    TestBed.tick();
    expect(editor.editable).toBe(false);
    reloading.resolve({ content: "latest", hash: "hash-2", editable: true });
    await eventually(() => expect(page.panel.edit.saving()).toBe(false));
    expect(editor.text).toBe("latest");
    expect(editor.editable).toBe(true);
    expect(fetchLatest).toHaveBeenCalledOnce();
    expect(page.toolbar.save()?.disabled).toBe(true);
    expect(page.panel.edit.notice()).toBeNull();
  });

  it("overwrites a conflict with the latest hash and keeps the edits", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, code: "conflict" })
      .mockResolvedValueOnce({ ok: true, hash: "hash-3" });
    const fetchLatest = vi
      .fn()
      .mockResolvedValue({ content: "theirs", hash: "hash-2", editable: true });
    const page = mountDetail(editableFile("before", { save, fetchLatest }));
    const editor = await page.beginEdit("mine");
    await page.panel.edit.save();
    page.panel.edit.overwrite();
    await eventually(() => expect(page.panel.edit.saving()).toBe(false));
    expect(save).toHaveBeenLastCalledWith({ content: "mine", expectedHash: "hash-2" });
    expect(editor.text).toBe("mine");
    expect(page.panel.edit.dirty()).toBe(false);
  });

  it("keeps the edits when a save fails, and clears the message on the next edit", async () => {
    const save = vi.fn().mockRejectedValue(new Error("Disk is full"));
    const content = editableFile("before", { save });
    const page = mountDetail(content);
    const editor = await page.beginEdit("local");
    expect(await page.panel.edit.save()).toBe(false);
    expect(page.panel.edit.notice()).toEqual({ kind: "error", message: "Disk is full" });
    expect(readFileDraft(content)?.content).toBe("local");
    editor.type("local again");
    expect(page.panel.edit.notice()).toBeNull();
  });
});

describe("the code editor", () => {
  it("drops an editor that finishes loading for a replaced file", async () => {
    const loads = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    let load = 0;
    const page = mountDetail(textFile("first"), {}, () => loads[load++]!.promise);
    expect(page.panel.edit.loadingEditor()).toBe(true);
    page.update({ content: textFile("second") });
    loads[1]!.resolve();
    const editor = await page.editorReady();
    loads[0]!.resolve();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.tick();
    expect(page.editors).toEqual([editor]);
    expect(editor.text).toBe("second");
    expect(page.editorHost.children).toHaveLength(1);
  });

  it("reports a failed load and starts again on request", async () => {
    const load = vi.fn(async () => {});
    load.mockRejectedValueOnce(new Error("Editor offline"));
    const page = mountDetail(textFile("text"), {}, load);
    await eventually(() => expect(page.panel.error()?.message).toBe("Editor offline"));
    expect(page.editors).toHaveLength(0);
    page.panel.edit.retryEditor();
    expect((await page.editorReady()).text).toBe("text");
    expect(page.panel.error()).toBeNull();
  });

  it("removes the editor with the panel", async () => {
    const page = mountDetail(textFile("text"));
    const editor = await page.editorReady();
    page.close();
    expect(editor.destroyed).toBe(true);
    expect(page.editorHost.children).toHaveLength(0);
  });
});

describe("a requested view", () => {
  const report = (name = "report.md", editable = true) => {
    const patch = { name, path: name };
    const text = `# Report\nReady for review: ${name}.\n`;
    return editable ? editableFile(text, {}, patch) : textFile(text, patch);
  };

  it("opens a file for editing once and keeps its draft on later requests", async () => {
    const content = report();
    const onFileInteraction = vi.fn();
    const page = mountDetail(content, {
      onFileInteraction,
      fileNavigation: { view: { file: content, view: "edit" } },
    });
    await eventually(() => expect(page.panel.edit.editing()).toBe(true));
    const editor = page.editor();
    const edits = () =>
      onFileInteraction.mock.calls.filter(([, interaction]) => interaction === "edit");
    expect(edits()).toEqual([[content, "edit"]]);
    editor.type("Unsaved report draft");
    for (const view of ["reading", "edit"] as const) {
      page.update({ fileNavigation: { view: { file: content, view } } });
      await eventually(() => expect(edits()).toHaveLength(view === "edit" ? 2 : 1));
      expect(page.editor()).toBe(editor);
      expect(editor.editable).toBe(true);
      expect(editor.text).toBe("Unsaved report draft");
      expect(page.toolbar.save()?.disabled).toBe(false);
    }
    expect(content.edit?.save).not.toHaveBeenCalled();
  });

  it("uses up a request for another file", async () => {
    const [first, second] = [report(), report("other.md")];
    const onFileInteraction = vi.fn();
    const fileNavigation = { view: { file: second, view: "edit" as const } };
    const page = mountDetail(first, { onFileInteraction, fileNavigation });
    await TestBed.inject(ApplicationRef).whenStable();
    page.update({ content: second });
    await Promise.resolve();
    TestBed.tick();
    expect(onFileInteraction).not.toHaveBeenCalled();
    expect(page.panel.edit.editing()).toBe(false);
    page.update({ fileNavigation: { view: { file: second, view: "edit" } } });
    await eventually(() => expect(page.panel.edit.editing()).toBe(true));
  });

  it("does not edit a read-only file", async () => {
    const content = report("report.md", false);
    const onFileInteraction = vi.fn();
    const page = mountDetail(content, {
      onFileInteraction,
      fileNavigation: { view: { file: content, view: "edit" } },
    });
    await Promise.resolve();
    TestBed.tick();
    await Promise.resolve();
    expect(onFileInteraction).not.toHaveBeenCalled();
    expect(page.panel.edit.editing()).toBe(false);
    expect(page.toolbar.edit()).toBeNull();
    expect(page.toolbar.save()).toBeNull();
  });
});
