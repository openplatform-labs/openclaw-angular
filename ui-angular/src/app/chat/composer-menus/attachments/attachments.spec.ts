import { computed, runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { releaseChatAttachmentPayloads } from "@ui/pages/chat/attachment-payload-store.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import { ChatAttachmentReadLifecycle } from "@ui/pages/chat/components/chat-attachment-reads.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createAttachmentFields } from "./attachment-fields";
import {
  attachmentReadStatus,
  createAttachmentPreview,
  type AttachmentTile,
} from "./attachment-preview";
import { createPastedTextLabel, type PastedTextSource } from "./pasted-text";

/** Vitest cannot turn a blob of jsdom into an address. */
beforeEach(() => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
});
afterEach(() => vi.restoreAllMocks());

const LIMITS = { maxBytes: 1024, maxImageBytes: 1024, maxBatchBytes: 4096 };

function setup(
  initial: readonly ChatAttachment[] = [],
  overrides: Partial<ChatAttachmentControlsProps> = {},
) {
  const attachments = signal<ChatAttachment[]>([...initial]);
  const revision = signal(0);
  const extra = signal(overrides);
  const reads = new ChatAttachmentReadLifecycle(() => revision.update((value) => value + 1));
  onTestFinished(() => {
    reads.abortReads();
    releaseChatAttachmentPayloads(attachments());
  });
  const controls = computed((): ChatAttachmentControlsProps => {
    revision();
    const readSignal = reads.readSignal;
    return {
      attachmentReads: reads,
      attachments: attachments(),
      attachmentLimits: LIMITS,
      readSignal,
      getAttachments: () => attachments(),
      onAttachmentsChange: (next) => attachments.set(next),
      onPendingReadsChange: (delta) => reads.updatePending(readSignal, delta),
      ...extra(),
    };
  });
  const preview = createAttachmentPreview(controls);
  const tile = <K extends AttachmentTile["kind"]>(index: number, kind: K) => {
    const found = preview()?.tiles[index];
    expect(found?.kind).toBe(kind);
    return found as Extract<AttachmentTile, { kind: K }>;
  };
  return {
    attachments,
    controls,
    extra,
    reads,
    preview,
    tile,
    names: () => attachments().map(({ fileName }) => fileName),
    settled: () => vi.waitFor(() => expect(reads.pendingReads).toBe(0)),
  };
}

function fieldPage(overrides: Partial<ChatAttachmentControlsProps> = {}) {
  const page = setup([], overrides);
  const fields = createAttachmentFields(page.controls);
  const input = document.createElement("input");
  input.type = "file";
  input.addEventListener("click", (event) => fields.click("file", event));
  input.addEventListener("change", (event) => fields.change("file", event));
  input.addEventListener("cancel", () => fields.cancel("file"));
  const pick = async (...files: File[]) => {
    Object.defineProperty(input, "files", { configurable: true, value: files });
    input.dispatchEvent(new Event("change"));
    await page.settled();
  };
  const open = () => input.dispatchEvent(new MouseEvent("click", { cancelable: true }));
  return { ...page, fields, input, pick, open };
}

const textFile = (name = "qa.txt") => new File(["synthetic"], name, { type: "text/plain" });

const pastedText = (id: string): ChatAttachment => ({
  id,
  mimeType: "text/plain",
  fileName: "pasted-text-123.txt",
  origin: "paste",
  dataUrl: "data:text/plain,Restored%20text",
});

describe("attachment fields", () => {
  it("asks for what the composer takes", () => {
    const page = fieldPage();
    expect(page.fields.kinds.map((kind) => page.fields.field(kind))).toEqual([
      { kind: "file", accept: undefined, multiple: true, capture: undefined },
      { kind: "photo", accept: "image/*", multiple: true, capture: undefined },
      { kind: "camera", accept: "image/*", multiple: false, capture: "environment" },
      { kind: "media", accept: "image/*,video/*", multiple: true, capture: undefined },
    ]);
    page.extra.set({ imagesOnly: true });
    expect(page.fields.field("file").accept).toBe("image/*");
  });

  it("rejects stale or cancelled files and admits a fresh selection", async () => {
    const first = new AbortController().signal;
    const page = fieldPage({ readSignal: first });
    page.open();
    page.extra.set({ readSignal: new AbortController().signal });
    await page.pick(textFile());
    await page.pick(textFile());
    expect(page.names()).toEqual([]);
    page.open();
    page.input.dispatchEvent(new Event("cancel"));
    await page.pick(textFile());
    expect(page.names()).toEqual([]);
    expect(page.open()).toBe(true);
    await page.pick(textFile());
    expect(page.names()).toEqual(["qa.txt"]);
  });

  it("opens no dialog while the composer is disabled or the draft is gone", async () => {
    const page = fieldPage({ disabled: true });
    expect(page.open()).toBe(false);
    page.extra.set({ readSignal: AbortSignal.abort() });
    expect(page.open()).toBe(false);
    await page.pick(textFile());
    expect(page.names()).toEqual([]);
  });

  it("refuses a file above the limit and keeps the others", async () => {
    const page = fieldPage();
    page.open();
    await page.pick(new File(["x".repeat(2000)], "big.bin"), textFile("small.txt"));
    expect(page.names()).toEqual(["small.txt"]);
  });
});

describe("attachment preview", () => {
  it("is empty without attachments and shows a read as it goes on", async () => {
    const page = fieldPage();
    expect(page.preview()).toBeNull();
    page.open();
    const picked = page.pick(textFile());
    expect(page.tile(0, "reading").removeLabel).toBe("Remove qa.txt");
    expect(attachmentReadStatus(page.controls())).toContain("1");
    await picked;
    expect(page.tile(0, "file").file).toMatchObject({ name: "qa.txt", family: "text" });
    expect(attachmentReadStatus(page.controls())).toBe("");
  });

  it("stops a read when its file is removed", async () => {
    const page = fieldPage();
    page.open();
    const picked = page.pick(textFile());
    page.preview()?.tiles[0]?.remove();
    await picked;
    expect(page.preview()).toBeNull();
    expect(page.names()).toEqual([]);
  });

  it("names full filenames and removes only the chosen one, including duplicate names", () => {
    const names = ["budget.csv", "notes.txt", "notes.txt", undefined, "   ", "تقرير.txt"];
    const originals = names.map((fileName, index): ChatAttachment => ({
      id: `named-${index}`,
      mimeType: "text/csv",
      fileName,
    }));
    const page = setup(originals);
    expect(page.preview()?.tiles.map(({ removeLabel }) => removeLabel)).toEqual(
      names.map((name) => (name?.trim() ? `Remove ${name}` : "Remove attachment")),
    );
    page.preview()?.tiles[2]?.remove();
    expect(page.attachments().map(({ id }) => id)).toEqual(
      originals.filter((_, index) => index !== 2).map(({ id }) => id),
    );
  });

  it("offers to compress a video, reports progress and names the retry", () => {
    const page = setup();
    const file = new File(["movie"], "clip.mp4", { type: "video/mp4" });
    const destination = {
      getAttachments: () => page.attachments(),
      onAttachmentsChange: (next: ChatAttachment[]) => page.attachments.set(next),
    };
    const [first, second] = page.reads.begin([file, file], [], destination, LIMITS);
    if (!first || !second) {
      throw new Error("Two reads");
    }
    const compress = vi.fn();
    first.preparation = "offer";
    first.compress = compress;
    page.reads.updateProgress(first, 0);
    const offer = page.tile(0, "video-preparation").preparation;
    expect(offer).toMatchObject({ state: "offer", action: { label: undefined } });
    offer.action?.run();
    expect(compress).toHaveBeenCalledOnce();

    first.preparation = "compressing";
    page.reads.updateProgress(first, 0.426);
    expect(page.tile(0, "video-preparation").preparation).toMatchObject({
      state: "compressing",
      progress: 0.426,
      status: expect.stringContaining("42"),
      action: undefined,
    });

    page.reads.failCompression(first, "chat.attachments.readFailed", compress);
    const failed = page.tile(0, "video-preparation").preparation;
    expect(failed.state).toBe("error");
    expect(failed.error).toBeTruthy();
    expect(failed.action?.label).toContain("clip.mp4");
    expect(failed.action?.label).toContain("1");
    page.reads.remove(second);
    expect(page.tile(0, "video-preparation").preparation.action?.label).toMatch(/: clip\.mp4$/);
  });

  it("opens an image, and gives a browser annotation its own card", () => {
    const onOpenImage = vi.fn();
    const onRemoveAttachment = vi.fn();
    const image: ChatAttachment = {
      id: "image",
      mimeType: "image/png",
      fileName: "still.png",
      dataUrl: "data:image/png;base64,aGk=",
    };
    const page = setup(
      [
        image,
        {
          ...image,
          id: "annotation",
          browserAnnotation: {
            title: " ",
            displayUrl: "example.test",
            markedRegionCount: 2,
          } as NonNullable<ChatAttachment["browserAnnotation"]>,
        },
      ],
      { onOpenImage, onRemoveAttachment },
    );
    const shown = page.tile(0, "image").image;
    shown.open?.run();
    expect(onOpenImage).toHaveBeenCalledExactlyOnceWith({ src: shown.src, title: "still.png" });
    const annotation = page.tile(1, "annotation");
    expect(annotation).toMatchObject({
      name: "example.test",
      regions: expect.stringContaining("2"),
    });
    annotation.remove();
    expect(onRemoveAttachment).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "annotation" }),
    );
  });
});

describe("pasted text", () => {
  it("returns to the message field with the current draft", () => {
    const previous = vi.fn();
    const current = vi.fn();
    const page = setup([pastedText("pasted")], { draft: "Earlier draft", onDraftChange: previous });
    const { actions } = page.tile(0, "pasted-text");
    page.extra.set({ draft: "Current draft", onDraftChange: current, disabled: true });
    actions.restore();
    expect(current).not.toHaveBeenCalled();
    page.extra.set({ draft: "Current draft", onDraftChange: current });
    actions.restore();
    expect(previous).not.toHaveBeenCalled();
    expect(current).toHaveBeenCalledExactlyOnceWith("Current draft\n\nRestored text");
    expect(page.names()).toEqual([]);
  });

  it("removes only the chosen card without changing the draft", () => {
    const onDraftChange = vi.fn();
    const page = setup([pastedText("first"), pastedText("second")], { onDraftChange });
    page.tile(0, "pasted-text").remove();
    expect(page.attachments().map(({ id }) => id)).toEqual(["second"]);
    expect(onDraftChange).not.toHaveBeenCalled();
  });

  it("shows the text beside the chat until the draft lets it go", () => {
    const onOpenSidebar = vi.fn();
    const page = setup([pastedText("pasted")], { onOpenSidebar });
    const { actions } = page.tile(0, "pasted-text");
    actions.open?.();
    const content = onOpenSidebar.mock.calls[0]?.[0];
    expect(content).toMatchObject({
      kind: "attachment",
      plainText: true,
      sourceIdentity: "pasted",
    });
    expect(content.resolveSource()).toMatchObject({ status: "ready" });
    page.attachments.set([]);
    expect(content.resolveSource()).toEqual({ status: "unavailable" });
  });

  it("names the card with its first words, and forgets them with the chat", async () => {
    const source = signal<PastedTextSource>({ src: "data:text/plain,Hello%20there", scope: "one" });
    const label = runInInjectionContext(createPageInjector(), () => createPastedTextLabel(source));
    expect(label()).toBe("Pasted text");
    TestBed.tick();
    await vi.waitFor(() => expect(label()).toBe("Hello there"));
    source.set({ src: undefined, scope: "two" });
    expect(label()).toBe("Pasted text");
    TestBed.tick();
    source.set({ src: "data:broken", scope: "three" });
    TestBed.tick();
    await Promise.resolve();
    expect(label()).toBe("Pasted text");
  });
});
