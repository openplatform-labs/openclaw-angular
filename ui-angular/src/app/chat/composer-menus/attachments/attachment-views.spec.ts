import { Component, computed, input, signal, type WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { releaseChatAttachmentPayloads } from "@ui/pages/chat/attachment-payload-store.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import { createChatAttachmentInputHandle } from "@ui/pages/chat/components/chat-attachment-inputs.ts";
import { ChatAttachmentReadLifecycle } from "@ui/pages/chat/components/chat-attachment-reads.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import {
  eventually,
  mountView,
  named,
  required,
} from "../../media/attachments/testing/attachment-page";
import { ChatAttachmentInputs } from "./attachment-inputs";
import type { DraftCommentsContext } from "./attachment-preview-strip";
import { AttachmentPreview, AttachmentReadStatus } from "./attachment-preview-view";

@Component({
  imports: [AttachmentPreview, AttachmentReadStatus, ChatAttachmentInputs],
  template: `
    <app-attachment-preview [controls]="controls()" [comments]="shown() ? comments : undefined" />
    <app-attachment-read-status [controls]="controls()" />
    <app-chat-attachment-inputs [controls]="controls()" [inputHandle]="handle" />
    <ng-template #comments let-view>
      <p class="comments">{{ describe(view) }}</p>
    </ng-template>
  `,
})
class Composer {
  readonly controls = input.required<ChatAttachmentControlsProps>();
  readonly shown = input(false);
  readonly handle = createChatAttachmentInputHandle();
  readonly describe = ({ comments, editable, disabled }: DraftCommentsContext["$implicit"]) =>
    `${comments.length} ${editable ? "editable" : "fixed"} ${disabled ? "off" : "on"}`;
}

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
  vi.stubGlobal("isSecureContext", false);
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});
afterEach(() => {
  dom.restore();
  vi.restoreAllMocks();
});

function compose(
  initial: readonly ChatAttachment[] = [],
  overrides: Partial<ChatAttachmentControlsProps> = {},
) {
  const attachments: WritableSignal<ChatAttachment[]> = signal([...initial]);
  const revision = signal(0);
  const extra = signal(overrides);
  const reads = new ChatAttachmentReadLifecycle(() => revision.update((value) => value + 1));
  onTestFinished(() => {
    reads.abortReads();
    releaseChatAttachmentPayloads(attachments());
  });
  const controls = computed((): ChatAttachmentControlsProps => {
    revision();
    const { readSignal } = reads;
    return {
      attachmentReads: reads,
      attachments: attachments(),
      attachmentLimits: { maxBytes: 1024, maxImageBytes: 1024, maxBatchBytes: 4096 },
      readSignal,
      getAttachments: () => attachments(),
      onAttachmentsChange: (next) => attachments.set(next),
      onPendingReadsChange: (delta) => reads.updatePending(readSignal, delta),
      ...extra(),
    };
  });
  const view = mountView(Composer, { controls: controls() });
  const { element, fixture } = view;
  const update = () => view.set({ controls: controls() });
  const field = (kind: string) =>
    required(element.querySelector<HTMLInputElement>(`.agent-chat__${kind}-input`), kind);
  return {
    ...view,
    attachments,
    reads,
    update,
    field,
    handle: fixture.componentInstance.handle,
    change(next: Partial<ChatAttachmentControlsProps>) {
      extra.set(next);
      update();
    },
    strip: () => element.querySelector<HTMLElement>(".chat-attachments-preview"),
    tiles: () => [...element.querySelectorAll<HTMLElement>(".chat-attachment-thumb")],
    dialog: () => element.querySelector("openclaw-modal-dialog"),
    async pick(kind: string, ...files: File[]) {
      const target = field(kind);
      Object.defineProperty(target, "files", { configurable: true, value: files });
      target.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.waitFor(() => expect(reads.pendingReads).toBe(0));
      update();
    },
  };
}

const text = (name: string, id = name): ChatAttachment => ({
  id,
  mimeType: "text/plain",
  fileName: name,
  dataUrl: "data:text/plain,Report",
});
const clicks = (element: HTMLElement) =>
  vi.spyOn(element, "click").mockImplementation(() => undefined);

describe("the strip of a draft", () => {
  it("arrives with the first file and leaves with the last one", async () => {
    const page = compose();
    const status = required(page.element.querySelector(".chat-attachments-status"), "the status");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe("");
    page.reads.updatePending(page.reads.readSignal, 1);
    page.reads.updatePending(page.reads.readSignal, 1);
    page.update();
    expect(status.textContent).toContain("Preparing 2 attachments");
    expect(page.strip()).toBeNull();
    page.attachments.set([text("report.txt")]);
    page.update();
    await eventually(() =>
      expect(page.element.querySelector(".chat-attachment-file__name")?.textContent?.trim()).toBe(
        "report.txt",
      ),
    );
    named(page.element, "Remove report.txt").click();
    page.update();
    expect(page.attachments()).toEqual([]);
    expect(page.strip()).toBeNull();
  });

  it("removes only the pressed one of two files with the same name", async () => {
    const page = compose([text("notes.txt", "a"), text("notes.txt", "b"), text("budget.csv", "c")]);
    await eventually(() => expect(page.tiles()).toHaveLength(3));
    const [, second] = page.tiles();
    const [first] = page.tiles();
    required(second?.querySelector<HTMLButtonElement>(".chat-attachment-remove"), "x").click();
    page.update();
    expect(page.attachments().map(({ id }) => id)).toEqual(["a", "c"]);
    expect(page.tiles()[0]).toBe(first);
  });

  it("cannot be changed while the message is sent", async () => {
    const page = compose([text("notes.txt")], { disabled: true });
    await eventually(() => expect(page.strip()).not.toBeNull());
    expect(page.strip()?.dataset["disabled"]).toBe("true");
    const remove = named(page.element, "Remove notes.txt") as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    remove.click();
    expect(page.attachments()).toHaveLength(1);
  });

  it("shows a read, its picture, and gives an annotated page the focus of the browser", async () => {
    const release = vi.fn();
    const registerBrowserAnnotationFocus = vi.fn(() => release);
    const page = compose([], { onOpenImage: vi.fn(), registerBrowserAnnotationFocus });
    page.attachments.set([
      {
        id: "image",
        mimeType: "image/png",
        fileName: "a.png",
        dataUrl: "data:image/png;base64,cG5n",
      },
      {
        id: "page",
        mimeType: "image/png",
        fileName: "page.png",
        dataUrl: "data:image/png;base64,cG5n",
        browserAnnotation: {
          title: "Pricing",
          displayUrl: "example.com",
          modelContext: "page",
          markedRegionCount: 2,
          inspectedElement: false,
        },
      },
    ]);
    page.update();
    await eventually(() => expect(page.tiles()).toHaveLength(2));
    const card = required(page.tiles()[1], "the annotated page");
    expect(card.getAttribute("role")).toBe("group");
    expect(card.dataset["attachmentId"]).toBe("page");
    expect(registerBrowserAnnotationFocus).toHaveBeenCalledExactlyOnceWith(
      "page",
      card.querySelector(".chat-message-image-button"),
    );
    page.update();
    expect(registerBrowserAnnotationFocus).toHaveBeenCalledOnce();
    page.attachments.update((list) => list.filter(({ id }) => id !== "page"));
    page.update();
    expect(release).toHaveBeenCalledOnce();
  });

  it("puts a pasted text back, and names it by its first words", async () => {
    const onDraftChange = vi.fn();
    const page = compose(
      [
        {
          ...text("pasted-text-123.txt"),
          origin: "paste",
          dataUrl: "data:text/plain,Restored%20text",
        },
      ],
      { draft: "", onDraftChange },
    );
    await eventually(() => expect(page.strip()?.textContent).toContain("Restored text"));
    expect(page.tiles()[0]?.className).toContain("chat-attachment-thumb--pasted-text");
    named(page.element, /show in text field/iu).click();
    await eventually(() => expect(onDraftChange).toHaveBeenCalled());
    page.update();
    expect(page.attachments()).toEqual([]);
  });

  it("keeps the focus on a pasted text while another file arrives, and uses the current draft", async () => {
    const earlier = vi.fn();
    const onDraftChange = vi.fn();
    const pasted: ChatAttachment = {
      ...text("pasted-text-123.txt"),
      origin: "paste",
      dataUrl: "data:text/plain,Restored%20text",
    };
    const page = compose([pasted], { draft: "Earlier draft", onDraftChange: earlier });
    await eventually(() => expect(page.strip()?.textContent).toContain("Restored text"));
    const restore = named(page.element, /show in text field/iu) as HTMLButtonElement;
    restore.focus();
    page.attachments.update((list) => [...list, text("peer.txt")]);
    page.change({ draft: "Current draft", onDraftChange });
    expect(page.tiles()).toHaveLength(2);
    expect(named(page.element, /show in text field/iu)).toBe(restore);
    expect(document.activeElement).toBe(restore);

    page.change({ draft: "Current draft", onDraftChange, disabled: true });
    expect(restore.disabled).toBe(true);
    restore.click();
    page.change({ draft: "Current draft", onDraftChange, disabled: false });
    expect(restore.disabled).toBe(false);
    restore.click();
    await eventually(() =>
      expect(onDraftChange).toHaveBeenCalledExactlyOnceWith("Current draft\n\nRestored text"),
    );
    expect(earlier).not.toHaveBeenCalled();
    expect(page.attachments().map(({ fileName }) => fileName)).toEqual(["peer.txt"]);
  });

  it("hands the comments to their view, or counts them and removes all", async () => {
    const comment = (id: string): ChatAttachment => ({
      ...text("selection-comment.txt", id),
      selectionAnnotation: { text: "hello", start: 0, end: 5, comment: "Why?", sessionKey: "main" },
    });
    const page = compose([comment("one"), text("notes.txt"), comment("two")]);
    await eventually(() => expect(page.element.textContent).toContain("2 comments"));
    expect(page.element.querySelectorAll(".chat-attachment-remove")).toHaveLength(2);
    page.set({ shown: true });
    expect(page.element.querySelector(".comments")?.textContent).toBe("2 editable on");
    page.set({ shown: false });
    named(page.element, "Remove all comments").click();
    page.update();
    expect(page.attachments().map(({ id }) => id)).toEqual(["notes.txt"]);
  });
});

describe("the file fields of a composer", () => {
  it("take what their kind asks for and keep limits", async () => {
    const page = compose();
    expect(
      ["file", "photo", "camera", "media"].map((kind) => {
        const { accept, multiple } = page.field(kind);
        return [accept, multiple, page.field(kind).getAttribute("capture")];
      }),
    ).toEqual([
      ["", true, null],
      ["image/*", true, null],
      ["image/*", false, "environment"],
      ["image/*,video/*", true, null],
    ]);
    page.handle.open("file");
    await page.pick(
      "file",
      new File(["synthetic"], "qa.txt", { type: "text/plain" }),
      new File([new Uint8Array(2048)], "large.bin", { type: "application/octet-stream" }),
    );
    expect(page.attachments().map(({ fileName }) => fileName)).toEqual(["qa.txt"]);
    await page.pick("file");
    expect(page.attachments()).toHaveLength(1);
  });

  it("belong to their composer until it goes away", () => {
    const [first, second] = [compose(), compose()];
    const pressed = [
      clicks(first.field("file")),
      clicks(first.field("photo")),
      clicks(second.field("file")),
    ];
    const counts = () => pressed.map(({ mock }) => mock.calls.length);
    first.handle.open("file");
    expect(counts()).toEqual([1, 0, 0]);
    first.handle.openNative("photo");
    second.handle.open("file");
    expect(counts()).toEqual([1, 1, 1]);
    first.remove();
    second.remove();
    expect(first.handle.open("file")).toBe(false);
    first.handle.openNative("photo");
    second.handle.open("file");
    expect(counts()).toEqual([1, 1, 1]);
  });

  it("are not there while uploads are off", () => {
    const page = compose([], {
      uploadConfig: { current: { uploadsEnabled: false } },
    } as Partial<ChatAttachmentControlsProps>);
    expect(page.element.querySelector("input")).toBeNull();
    expect(page.handle.open("file")).toBe(false);
    page.change({});
    expect(page.element.querySelectorAll("input[type=file]")).toHaveLength(4);
  });

  it.each([false, true])("open the camera for one picture (Android: %s)", async (android) => {
    if (android) {
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
        "Android Chrome/153.0.0.0 Mobile Safari/537.36",
      );
    }
    const page = compose();
    const native = clicks(page.field("camera"));
    page.handle.open("camera");
    if (android) {
      expect(native).toHaveBeenCalledOnce();
      TestBed.tick();
      expect(page.dialog()).toBeNull();
    } else {
      expect(native).not.toHaveBeenCalled();
      await eventually(() => expect(page.dialog()?.textContent).toContain("Use device camera"));
      named(page.element, "Use device camera").click();
      expect(native).toHaveBeenCalledOnce();
      TestBed.tick();
      expect(page.dialog()).toBeNull();
    }
    for (const unavailable of [
      { disabled: true },
      { cameraActive: false },
      { readSignal: AbortSignal.abort() },
    ]) {
      page.change(unavailable);
      page.handle.open("camera");
      TestBed.tick();
      expect(native).toHaveBeenCalledOnce();
      expect(page.dialog()).toBeNull();
    }
  });
});
