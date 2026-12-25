import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { redo, undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { canReloadControlUiDocument } from "@ui/app/document-reload-guard.ts";
import { readFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import type { FileSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { eventually } from "../../media/previews/testing/preview-page";
import { createDetailPanel, type DetailPanelProps } from "../viewers/detail-panel";
import { FILE_EDITOR } from "../viewers/file-editor";
import { editableFile, textFile } from "../viewers/testing/detail-page";
import { provideFileEditor } from "./file-editor-provider";
import { stubResize } from "./testing/layout";

/** jsdom draws nothing, and CodeMirror measures the text it shows. */
function stubTextLayout() {
  // SAFETY: CodeMirror only reads the length and the entries.
  const rects = [] as unknown as DOMRectList;
  Range.prototype.getClientRects = () => rects;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  onTestFinished(() => {
    Reflect.deleteProperty(Range.prototype, "getClientRects");
    Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
  });
}

/** The detail panel with the editor that the app uses. */
async function open(content: FileSidebarContent, patch: Partial<DetailPanelProps> = {}) {
  stubResize();
  stubTextLayout();
  const injector = createPageInjector([provideFileEditor()]);
  const parent = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => parent.remove());
  const props = signal<DetailPanelProps>({ content, attachmentRuntime: {}, ...patch });
  const panel = createDetailPanel(props, { editorHost: () => parent }, { injector });
  const view = () => EditorView.findFromDOM(parent)!;
  await eventually(() => {
    expect(panel.edit.loadingEditor()).toBe(false);
    expect(view()).not.toBeNull();
  });
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", {
      key,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    view().contentDOM.dispatchEvent(event);
    TestBed.tick();
    return event;
  };
  return {
    injector,
    panel,
    parent,
    props,
    view,
    press,
    lines: () => [...parent.querySelectorAll<HTMLElement>(".cm-line")],
    async beginEdit() {
      void panel.edit.edit();
      await eventually(() => expect(view().state.readOnly).toBe(false));
      await eventually(() => expect(document.activeElement).toBe(view().contentDOM));
    },
    insert(text: string, from = 0, to = from) {
      view().dispatch({ changes: { from, to, insert: text } });
      TestBed.tick();
    },
  };
}

describe("the code editor of a file", () => {
  it("shows a file that can be read by keyboard, with numbers and colours", async () => {
    const page = await open(textFile("const answer = 42;\n\nexport {};", { name: "answer.ts" }));
    const content = page.view().contentDOM;
    expect(content.getAttribute("aria-label")).toBe("answer.ts");
    expect(content.getAttribute("aria-readonly")).toBe("true");
    expect(content.getAttribute("role")).toBe("textbox");
    expect(content.tabIndex).toBe(0);
    expect(page.lines().map((line) => line.textContent)).toEqual([
      "const answer = 42;",
      "",
      "export {};",
    ]);
    await eventually(() =>
      expect(page.parent.querySelector(".tok-keyword")?.textContent).toBe("const"),
    );
    expect(page.parent.querySelector(".cm-lineNumbers")).not.toBeNull();
    // The browser would offer to save the whole page.
    expect(page.press("s").defaultPrevented).toBe(true);
    expect(page.panel.edit.dirty()).toBe(false);
  });

  it("never runs what is in a file", async () => {
    const source = '<img src="x" onerror="alert(1)">\n<script>alert(2)</script>';
    const page = await open(
      textFile(source, { name: "page.txt", language: "html", mimeType: "text/plain" }),
    );
    expect(page.parent.querySelector("img, script")).toBeNull();
    expect(page.view().state.doc.toString()).toBe(source);
  });

  it("marks characters that cannot be seen", async () => {
    const page = await open(textFile("a\u202eb\u0000c"));
    const marks = [...page.parent.querySelectorAll<HTMLElement>(".cm-specialChar")];
    expect(marks).toHaveLength(2);
    expect(page.panel.edit.text()).toBe("a\u202eb\u0000c");
  });

  it("edits, undoes and redoes with the draft in step", async () => {
    const content = editableFile("first\nsecond\rthird\r\nlast");
    const page = await open(content);
    await page.beginEdit();
    page.insert("x");
    expect(readFileDraft(content)?.content).toBe("xfirst\nsecond\nthird\nlast");
    expect(page.panel.edit.dirty()).toBe(true);
    expect(canReloadControlUiDocument()).toBe(false);
    expect(undo(page.view())).toBe(true);
    TestBed.tick();
    expect(page.panel.edit.dirty()).toBe(false);
    expect(page.panel.edit.text()).toBe("first\nsecond\rthird\r\nlast");
    expect(readFileDraft(content)).toBeUndefined();
    expect(canReloadControlUiDocument()).toBe(true);
    expect(redo(page.view())).toBe(true);
    TestBed.tick();
    expect(page.panel.edit.dirty()).toBe(true);
  });

  it.each(["\n", "\r\n", "\r"])("saves %j line endings with Mod-S", async (separator) => {
    const save = vi.fn().mockResolvedValue({ ok: true, hash: "hash-2" });
    const page = await open(editableFile(`alpha${separator}beta`, { save }));
    await page.beginEdit();
    page.insert("x");
    expect(page.press("s").defaultPrevented).toBe(true);
    await eventually(() => expect(page.panel.edit.dirty()).toBe(false));
    expect(save).toHaveBeenCalledWith({
      content: `xalpha${separator}beta`,
      expectedHash: "hash-1",
    });
    page.insert("first\r\nsecond\nthird\r", 0, page.view().state.doc.length);
    expect(await page.panel.edit.save()).toBe(true);
    expect(save).toHaveBeenLastCalledWith({
      content: ["first", "second", "third", ""].join(separator),
      expectedHash: "hash-2",
    });
    expect(page.lines()).toHaveLength(4);
  });

  it("keeps the edits in a conflict, and is read-only while it loads the file again", async () => {
    const latest = Promise.withResolvers<{ content: string; hash: string; editable: boolean }>();
    const save = vi.fn().mockResolvedValue({ ok: false, code: "conflict" });
    const page = await open(editableFile("before", { save, fetchLatest: () => latest.promise }));
    await page.beginEdit();
    page.insert("local ");
    page.press("s");
    await eventually(() => expect(page.panel.edit.notice()).toEqual({ kind: "conflict" }));
    expect(page.view().state.doc.toString()).toBe("local before");
    page.panel.edit.reload();
    TestBed.tick();
    expect(page.view().contentDOM.getAttribute("contenteditable")).toBe("false");
    latest.resolve({ content: "latest", hash: "hash-2", editable: true });
    await eventually(() => expect(page.view().state.doc.toString()).toBe("latest"));
    await eventually(() =>
      expect(page.view().contentDOM.getAttribute("contenteditable")).toBe("true"),
    );
    expect(page.panel.edit.dirty()).toBe(false);
  });

  it("opens again with the edits that were left", async () => {
    const content = editableFile("before");
    const first = await open(content);
    await first.beginEdit();
    first.insert("unsaved ");
    first.injector.destroy();
    expect(first.parent.childElementCount).toBe(0);
    const second = await open(content);
    expect(second.view().state.doc.toString()).toBe("unsaved before");
    expect(second.view().state.readOnly).toBe(false);
    second.panel.edit.discard();
    TestBed.tick();
    expect(second.view().state.doc.toString()).toBe("before");
    expect(second.view().state.readOnly).toBe(true);
  });

  it("switches colours and wrapping without losing the selection or the history", async () => {
    const content = editableFile("const answer = 42;", {}, { name: "answer.ts" });
    const page = await open(content);
    const view = page.view();
    await eventually(() => expect(page.parent.querySelector(".tok-keyword")).not.toBeNull());
    view.dispatch({ selection: { anchor: 0, head: 5 } });
    const { selection } = view.state;
    page.panel.presentation.setReadingMode("plain");
    TestBed.tick();
    expect(page.parent.querySelector(".tok-keyword")).toBeNull();
    page.panel.presentation.setReadingMode("highlighted");
    page.panel.presentation.toggleWrap();
    TestBed.tick();
    expect(page.parent.querySelector(".tok-keyword")).not.toBeNull();
    expect(view.contentDOM.classList.contains("cm-lineWrapping")).toBe(
      page.panel.presentation.wrap(),
    );
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(page.view()).toBe(view);
  });

  it("marks the line of a link and the lines that a search found", async () => {
    const page = await open(textFile("one\ntwo\none"), { fileNavigation: { line: 2 } });
    const marked = (name: string) =>
      page
        .lines()
        .flatMap((line, index) =>
          line.classList.contains(`file-view__line--${name}`) ? [index + 1] : [],
        );
    await eventually(() => expect(marked("target")).toEqual([2]));
    expect(page.lines()[1]?.dataset["line"]).toBe("2");
    const { search } = page.panel.presentation;
    search.toggle();
    search.setQuery("ONE");
    await eventually(() => expect(marked("match")).toEqual([1, 3]));
    expect(marked("current")).toEqual([1]);
    search.move(1);
    TestBed.tick();
    expect(marked("current")).toEqual([3]);
    search.close("close");
    TestBed.tick();
    expect(marked("match")).toEqual([]);
  });

  it("stays idle when other inputs of the panel change", async () => {
    const page = await open(editableFile("first\nsecond", {}, { line: 2 }));
    await page.beginEdit();
    page.insert("draft ");
    const updates = vi.spyOn(page.view(), "update");
    for (let index = 0; index < 10; index += 1) {
      page.props.update((props) => ({ ...props, execNode: `node-${index}` }));
      TestBed.tick();
    }
    expect(updates).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(page.view().contentDOM);
  });
});

it("gives the scroller of the file to its owner until the editor closes", async () => {
  const release = vi.fn();
  const onScrollPortRef = vi.fn(() => release);
  const page = await open(textFile("text"), { onScrollPortRef });
  expect(onScrollPortRef).toHaveBeenCalledExactlyOnceWith(page.view().scrollDOM);
  page.injector.destroy();
  expect(release).toHaveBeenCalledOnce();
});

it("reports selected text, which keeps a preview tab open", async () => {
  const onFileInteraction = vi.fn();
  const content = textFile("text");
  const page = await open(content, { onFileInteraction });
  page.view().dispatch({ selection: { anchor: 2 } });
  expect(onFileInteraction).not.toHaveBeenCalled();
  page.view().dispatch({ selection: { anchor: 0, head: 2 } });
  expect(onFileInteraction).toHaveBeenCalledExactlyOnceWith(content, "selection");
});

it("adds its styles once, with the first editor", async () => {
  const injector = createPageInjector([provideFileEditor()]);
  const load = injector.get(FILE_EDITOR);
  const styles = () => document.querySelectorAll("style").length;
  const before = styles();
  const create = await load();
  const added = styles() - before;
  expect(await load()).toBe(create);
  expect(styles() - before).toBe(added);
});
