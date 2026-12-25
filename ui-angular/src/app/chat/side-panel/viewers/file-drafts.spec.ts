import { TestBed } from "@angular/core/testing";
import { canReloadControlUiDocument } from "@ui/app/document-reload-guard.ts";
import {
  retryStaleChunkReloadWhenReachable,
  scheduleStaleChunkReload,
} from "@ui/app/stale-chunk-reload.ts";
import { setFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toastRecorder } from "../../../pages/chat/composer-state/testing/composer-page";
import {
  attachFileDraftReviewView,
  fileDraftReviews,
} from "../../../pages/chat/live-events/substitutes/file-draft-recovery-dialog";
import { eventually } from "../../media/previews/testing/preview-page";
import { editableFile, mountDetail } from "./testing/detail-page";

const BLOCKED =
  "This page can’t reload while you have unsaved file edits. Select Review file drafts.";

let detachReview: () => void;
beforeEach(() => {
  detachReview = attachFileDraftReviewView({});
});
afterEach(() => {
  detachReview();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const review = async () => {
  await eventually(() => expect(fileDraftReviews()).toHaveLength(1));
  return fileDraftReviews()[0]!;
};

describe("unsaved file edits and a reload of the document", () => {
  it("offers the edits of a closed file for recovery without the page that made them", async () => {
    const toasts = toastRecorder();
    const file = editableFile(
      "Saved content",
      {},
      {
        name: "notes 雪.md",
        path: "reports/notes 雪.md",
      },
    );
    const page = mountDetail(file);
    const text = "Unsaved café 雪 🦞\nKeep these bytes.\n";
    await page.beginEdit(text);
    page.close();

    expect(canReloadControlUiDocument(true)).toBe(false);
    await eventually(() => expect(toasts().at(-1)?.message).toBe(BLOCKED));
    void toasts().at(-1)!.onAction?.();
    const first = await review();
    expect(first.remaining().map(({ path, content }) => [path, content])).toEqual([
      [file.path, text],
    ]);
    first.finish();
    await eventually(() => expect(fileDraftReviews()).toEqual([]));
    expect(canReloadControlUiDocument(true)).toBe(false);
    void toasts().at(-1)!.onAction?.();
    const second = await review();
    second.discard(second.remaining()[0]!);
    expect(canReloadControlUiDocument()).toBe(true);
    expect(file.edit?.save).not.toHaveBeenCalled();
    expect(file.edit?.fetchLatest).not.toHaveBeenCalled();
  });

  it("tells drafts of the same path apart and never discards newer edits", async () => {
    const toasts = toastRecorder();
    const createFile = (sessionKey: string, paneLabel: string) =>
      editableFile(
        "Saved",
        { save: vi.fn().mockResolvedValue({ ok: true, hash: "saved-hash" }) },
        { draftContext: { sessionKey, sessionTitle: "Research", paneLabel } },
      );
    const first = createFile("agent:main:alpha", "Column 1, row 1");
    const second = createFile("agent:main:alpha", "Column 2, row 1");
    const later = createFile("agent:main:beta", "Column 1, row 1");
    setFileDraft(first, { content: "Original draft", expectedHash: "first-hash" });
    setFileDraft(second, { content: "Second draft", expectedHash: "second-hash" });
    const open = async () => {
      expect(canReloadControlUiDocument(true)).toBe(false);
      await eventually(() => expect(toasts().at(-1)?.message).toBe(BLOCKED));
      void toasts().at(-1)!.onAction?.();
      return review();
    };
    const opened = await open();
    expect(opened.remaining().map(({ content, context }) => [content, context])).toEqual([
      ["Original draft", first.draftContext],
      ["Second draft", second.draftContext],
    ]);
    setFileDraft(first, { content: "Newer draft", expectedHash: "newer-hash" });
    setFileDraft(later, { content: "Later draft", expectedHash: "later-hash" });
    const [stale, current] = opened.remaining();
    opened.discard(stale!);
    expect(opened.error()).toBe(
      "These edits changed. Close this dialog and review the drafts again.",
    );
    opened.discard(current!);
    expect(canReloadControlUiDocument()).toBe(false);
    opened.finish();
    await eventually(() => expect(fileDraftReviews()).toEqual([]));
    const reopened = await open();
    expect(reopened.remaining().map(({ content }) => content)).toEqual([
      "Newer draft",
      "Later draft",
    ]);
    reopened.finish();

    for (const [file, text, hash] of [
      [first, "Newer draft", "newer-hash"],
      [later, "Later draft", "later-hash"],
    ] as const) {
      const page = mountDetail(file);
      expect((await page.editorReady()).text).toBe(text);
      expect(await page.panel.edit.save()).toBe(true);
      expect(file.edit?.save).toHaveBeenCalledWith({ content: text, expectedHash: hash });
      page.close();
      expect(canReloadControlUiDocument()).toBe(file === later);
    }
  });

  it.each([
    { mode: "automatic", settle: "save" },
    { mode: "manual", settle: "discard" },
  ] as const)(
    "blocks an $mode reload until $settle resolves the last closed draft",
    async ({ mode, settle }) => {
      const fetchDocument = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));
      vi.stubGlobal("fetch", fetchDocument);
      const reload = vi.fn();
      const attempt = () => {
        const entries = new Map<string, string>();
        const storage = {
          getItem: (key: string) => entries.get(key) ?? null,
          setItem: (key: string, value: string) => void entries.set(key, value),
        };
        return mode === "automatic"
          ? scheduleStaleChunkReload({ storage, reload })
          : retryStaleChunkReloadWhenReachable({ storage, reload, timeoutMs: 0 });
      };
      const createFile = (name: string) =>
        editableFile(
          "Saved content",
          { save: vi.fn().mockResolvedValue({ ok: true, hash: "saved-hash" }) },
          { name, path: name },
        );
      const files = [createFile("first.txt"), createFile("second.txt")];
      await expect(attempt()).resolves.toBe(true);
      expect(reload).toHaveBeenCalledOnce();
      reload.mockClear();
      fetchDocument.mockClear();

      for (const file of files) {
        const page = mountDetail(file);
        await page.beginEdit(`Draft for ${file.name}`);
        page.close();
      }
      await expect(attempt()).resolves.toBe(false);
      expect(fetchDocument).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();

      for (const file of files) {
        const page = mountDetail(file);
        expect((await page.editorReady()).text).toBe(`Draft for ${file.name}`);
        if (settle === "save") {
          await page.panel.edit.save();
          expect(file.edit?.save).toHaveBeenCalledWith({
            content: `Draft for ${file.name}`,
            expectedHash: "hash-1",
          });
        } else {
          page.panel.edit.discard();
        }
        TestBed.tick();
        page.close();
        await expect(attempt()).resolves.toBe(file === files[1]);
      }
      expect(reload).toHaveBeenCalledOnce();
      expect(fetchDocument).toHaveBeenCalledOnce();
    },
  );
});
