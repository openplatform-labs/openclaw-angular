import { ChangeDetectionStrategy, Component, EnvironmentInjector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import {
  getChatAttachmentDataUrl,
  releaseChatAttachmentPayload,
} from "@ui/pages/chat/attachment-payload-store.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import { createChatSelectionAttachment } from "@ui/pages/chat/components/chat-selection-attachment.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ToastService } from "../../../core/toasts/toast.service";
import { wait } from "../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { flush, waitFor } from "../../tools/cards/testing/settle";
import {
  registerChatAnnotationEditor,
  removeChatSelectionPopup,
} from "../../transcript/view/selection-popup";
import { ChatCommentController } from "./chat-comment-controller";
import { ChatSelectionAnnotations } from "./chat-selection-annotations";
import type { ChatCommentAction } from "./comment-actions";
import { registerChatCommentViews } from "./register-comment-views";

/** Port of ui/src/pages/chat/components/chat-comment-controller.test.tsx. */
prepareJsdomForPopovers();

const payloads = new Set<string>();
const annotation = (
  comment = "Original comment",
  sessionKey = "agent:main:main",
  text = "Selected passage",
) => ({ text, comment, sessionKey, start: 0, end: text.length });
const comment = (id: string, value = annotation()): ChatAttachment => ({
  id,
  mimeType: "text/plain",
  selectionAnnotation: value,
});
const file = (id: string): ChatAttachment => ({
  id,
  mimeType: "text/plain",
  fileName: "notes.txt",
  dataUrl: "data:text/plain;base64,bm90ZXM=",
});
const input = () => document.querySelector<HTMLTextAreaElement>(".chat-annotation-editor textarea");
const action = (detail: ChatCommentAction) =>
  new CustomEvent("openclaw-comment-action", { bubbles: true, composed: true, detail });

function toastRecorder() {
  const toasts = TestBed.inject(ToastService);
  const element = document.body.appendChild(document.createElement("openclaw-toast-host"));
  TestBed.runInInjectionContext(() => toasts.connectHost(element));
  onTestFinished(() => {
    toasts.dismissAll();
    element.remove();
  });
  return () => toasts.entries().map(({ options }) => options);
}

@Component({
  selector: "app-test-comments",
  imports: [ChatCommentController, ChatSelectionAnnotations],
  template: `
    <div (openclaw-comment-action)="unhandled.push($event)">
      <section class="chat">
        <openclaw-chat-comment-controller
          paneId="pane"
          [props]="props()"
          [sessionKey]="sessionKey()"
          [presented]="presented()"
          [disabled]="disabled()"
          [onFocusComposer]="focusComposer"
          [visiblePin]="visiblePin()"
        />
        @if (previewShown()) {
          <div class="chat-attachments-preview">
            <app-chat-selection-annotations [attachments]="props().attachments ?? []" />
          </div>
        }
      </section>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CommentsPage {
  readonly props = signal<ChatAttachmentControlsProps>({});
  readonly sessionKey = signal("agent:main:main");
  readonly presented = signal(true);
  readonly disabled = signal(false);
  readonly previewShown = signal(true);
  readonly visiblePin = signal<((id: string) => HTMLElement | undefined) | undefined>(undefined);
  readonly focusComposer = vi.fn();
  readonly unhandled: Event[] = [];
}

beforeEach(() => {
  onTestFinished(registerChatCommentViews(TestBed.inject(EnvironmentInjector)));
});

afterEach(() => {
  removeChatSelectionPopup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const id of payloads) {
    releaseChatAttachmentPayload(id);
  }
  payloads.clear();
});

async function mountComments(additional: ChatAttachment[] = []) {
  const attachment = createChatSelectionAttachment(annotation(), {}, 0)!;
  let attachments: ChatAttachment[] = [attachment, ...additional];
  const own = (items: ChatAttachment[]) => items.forEach((item) => payloads.add(item.id));
  own(attachments);
  const signalOwner = new AbortController();
  const fixture = TestBed.createComponent(CommentsPage);
  const page = fixture.componentInstance;
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  const updateProps = (patch: Partial<ChatAttachmentControlsProps>) => {
    page.props.update((props) => ({ ...props, ...patch }));
    flush();
  };
  updateProps({
    attachments,
    getAttachments: () => attachments,
    readSignal: signalOwner.signal,
    onAttachmentsChange: (next) => {
      attachments = next;
      own(next);
      page.props.update((props) => ({ ...props, attachments }));
    },
  });
  const chip = () => root.querySelector<HTMLElement>(".chat-selection-annotations__trigger")!;
  const isOpen = () => document.querySelector(".tooltip-surface:popover-open") !== null;
  const surface = () => root.querySelector<HTMLElement>(".tooltip-surface");
  const open = async () => {
    chip().focus();
    await waitFor(() => expect(surface()?.matches(":popover-open")).toBe(true));
    // Its content takes the focus from the next frame on.
    await wait(50);
  };
  const button = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!;
  const edit = async () => {
    await open();
    button('button[aria-label="Edit comment 1"]').click();
    await waitFor(() => expect(input()).not.toBeNull());
  };
  const save = () =>
    [...document.querySelectorAll<HTMLButtonElement>(".chat-annotation-editor__controls button")]
      .filter((item) => item.textContent.trim() === "Save")
      .at(0)!;
  const replace = (text: string) => {
    input()!.value = text;
    save().click();
    flush();
  };
  return {
    attachment,
    page,
    root,
    controller: root.querySelector<HTMLElement>("openclaw-chat-comment-controller")!,
    updateProps,
    signalOwner,
    chip,
    isOpen,
    open,
    button,
    edit,
    save,
    replace,
    attachments: () => attachments,
  };
}

describe("comment actions", () => {
  it("focuses the composer after deleting the last comment", async () => {
    const view = await mountComments();
    await view.open();
    view.button('button[aria-label="Delete comment"]').click();
    flush();
    expect(view.attachments()).toEqual([]);
    expect(view.page.focusComposer).toHaveBeenCalledOnce();
    expect(view.root.querySelector(".chat-comment-preview")).toBeNull();
    expect(view.page.unhandled).toEqual([]);
  });

  it.each(["open", "closed", "removed"] as const)(
    "moves the focus to the next Delete button only while the card stays open (%s)",
    async (presentation) => {
      const second = comment(
        "second-comment",
        annotation("Another comment", "agent:main:main", "Another passage"),
      );
      const view = await mountComments([second]);
      await view.open();
      const nextDelete = view.button('[data-comment-delete="second-comment"]');
      const focus = vi.spyOn(nextDelete, "focus");
      view.button("[data-comment-delete]").click();
      flush();
      expect(view.attachments()).toEqual([second]);
      if (presentation === "closed") {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await waitFor(() =>
          expect(view.root.querySelector(".tooltip-surface")?.matches(":popover-open")).toBe(false),
        );
      } else if (presentation === "removed") {
        view.page.previewShown.set(false);
        flush();
      }
      await wait(50);
      expect(focus).toHaveBeenCalledTimes(presentation === "open" ? 1 : 0);
      if (presentation === "open") {
        expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      }
      expect(view.page.focusComposer).not.toHaveBeenCalled();
    },
  );

  it("keeps an editor across draft renders and retires it when composition is disabled", async () => {
    const view = await mountComments();
    view.controller.dispatchEvent(action({ action: "edit", id: view.attachment.id }));
    await waitFor(() => expect(input()).not.toBeNull());
    const editor = input()!;
    expect(editor.value).toBe("Original comment");
    editor.value = "A draft that must survive";
    view.updateProps({ draft: "A new draft" });
    expect(input()).toBe(editor);
    expect(editor.value).toBe("A draft that must survive");
    view.page.disabled.set(true);
    flush();
    expect(input()).toBeNull();
  });

  it("keeps overflowing edits correctable and counts only the replacement toward the budget", async () => {
    const toasts = toastRecorder();
    const retainedFile = file("retained-file");
    const view = await mountComments([retainedFile]);
    const originalPayload = getChatAttachmentDataUrl(view.attachment)!;
    const originalBytes = atob(originalPayload.split(",")[1]!).length;
    view.updateProps({
      attachmentLimits: {
        maxBytes: 10_000,
        maxImageBytes: 10_000,
        maxBatchBytes: originalBytes + 5,
      },
    });
    let detail: ChatCommentAction | undefined;
    const preview = view.root.querySelector(".chat-attachments-preview")!;
    preview.addEventListener("openclaw-comment-action", (event) => {
      detail = (event as CustomEvent<ChatCommentAction>).detail;
    });
    await view.edit();
    expect(detail).toMatchObject({ id: view.attachment.id, action: "edit" });
    expect(detail?.anchor).toBe(view.chip());
    expect(input()?.value).toBe("Original comment");
    view.replace("Original comment!");
    expect(input()?.value).toBe("Original comment!");
    expect(view.attachments()).toEqual([view.attachment, retainedFile]);
    expect(getChatAttachmentDataUrl(view.attachment)).toBe(originalPayload);
    expect(toasts()).toMatchObject([{ message: "Over the size limit. Try a smaller file." }]);

    view.replace("Replaced comment");
    expect(input()).toBeNull();
    expect(view.attachments()).toMatchObject([
      { selectionAnnotation: { comment: "Replaced comment" } },
      retainedFile,
    ]);
    expect(getChatAttachmentDataUrl(view.attachment)).toBeNull();
    expect(getChatAttachmentDataUrl(retainedFile)).toBe(retainedFile.dataUrl);
  });

  it("returns the focus to the pin of the replacement, or to the chip", async () => {
    const view = await mountComments();
    await view.edit();
    view.replace("Saved from the chip");
    await waitFor(() => expect(document.activeElement).toBe(view.chip()));

    const pin = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => pin.remove());
    const visiblePin = vi.fn((_id: string): HTMLElement | undefined => pin);
    view.page.visiblePin.set(visiblePin);
    flush();
    view.chip().blur();
    await view.edit();
    view.replace("Saved from the pin");
    await waitFor(() => expect(document.activeElement).toBe(pin));
    expect(visiblePin).toHaveBeenLastCalledWith(view.attachments()[0]!.id);
    expect(view.page.focusComposer).not.toHaveBeenCalled();
  });

  it("returns the focus to the chip when the edit is cancelled", async () => {
    const view = await mountComments();
    await view.edit();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(input()).toBeNull();
    expect(document.activeElement).toBe(view.chip());
    expect(view.attachments()).toEqual([view.attachment]);
  });

  it("removes all comments of the session and keeps other attachments and their payloads", async () => {
    const createComment = (sessionKey: string) =>
      createChatSelectionAttachment(
        annotation("Keep its context", sessionKey, "Another passage"),
        {},
        0,
      )!;
    const second = createComment("agent:main:main");
    const otherSession = createComment("agent:main:other");
    const ordinaryFile = file("ordinary-file");
    const toasts = toastRecorder();
    const view = await mountComments([second, ordinaryFile, otherSession]);
    await view.edit();
    view.button('button[aria-label="Remove all comments"]').click();
    expect(view.attachments()).toEqual([ordinaryFile, otherSession]);
    expect(getChatAttachmentDataUrl(view.attachment)).toBeNull();
    expect(getChatAttachmentDataUrl(second)).toBeNull();
    expect(getChatAttachmentDataUrl(otherSession)).not.toBeNull();
    expect(toasts()).toEqual([]);
    expect(input()).toBeNull();
    expect(view.page.focusComposer).toHaveBeenCalledOnce();
  });

  it("keeps the payloads when the owner refuses the change", async () => {
    const view = await mountComments();
    view.updateProps({ onAttachmentsChange: () => false });
    view.controller.dispatchEvent(action({ action: "delete", id: view.attachment.id }));
    expect(view.attachments()).toEqual([view.attachment]);
    expect(getChatAttachmentDataUrl(view.attachment)).not.toBeNull();
  });

  it.each(["disabled", "hidden", "aborted"] as const)(
    "retires an open editor and rejects its detached Save control when %s",
    async (reason) => {
      const view = await mountComments();
      await view.edit();
      input()!.value = "Retired edit";
      const save = view.save();
      if (reason === "disabled") {
        view.page.disabled.set(true);
      } else if (reason === "hidden") {
        view.page.presented.set(false);
      } else {
        view.signalOwner.abort();
      }
      flush();
      expect(input()).toBeNull();
      save.click();
      view.controller.dispatchEvent(action({ action: "delete-all" }));
      expect(view.attachments()[0]?.selectionAnnotation?.comment).toBe("Original comment");
      // Nobody else would have to act on it, but it is not swallowed either.
      expect(view.page.unhandled).toHaveLength(1);
    },
  );

  it("transfers editor abort ownership when the read signal changes", async () => {
    const view = await mountComments();
    await view.edit();
    const nextOwner = new AbortController();
    view.updateProps({ readSignal: nextOwner.signal });
    expect(input()).toBeNull();
    await view.edit();
    view.signalOwner.abort();
    expect(input()).not.toBeNull();
    nextOwner.abort();
    expect(input()).toBeNull();
  });

  it("retires the editor with the session and when the chat goes away", async () => {
    const view = await mountComments();
    await view.edit();
    view.page.sessionKey.set("agent:main:other");
    flush();
    expect(input()).toBeNull();
    view.page.sessionKey.set("agent:main:main");
    flush();
    await view.edit();
    TestBed.resetTestingModule();
    expect(input()).toBeNull();
  });

  it("reports an editor that cannot be loaded", async () => {
    const toasts = toastRecorder();
    const view = await mountComments();
    onTestFinished(
      registerChatAnnotationEditor(() => Promise.reject(new Error("The editor is missing"))),
    );
    view.controller.dispatchEvent(action({ action: "edit", id: view.attachment.id }));
    await waitFor(() => expect(toasts()).toMatchObject([{ severity: "error" }]));
    expect(input()).toBeNull();
  });
});

describe("comments of a draft", () => {
  it("can be removed but not changed where editing is off", () => {
    const fixture = TestBed.createComponent(ChatSelectionAnnotations);
    onTestFinished(() => fixture.destroy());
    fixture.componentRef.setInput("attachments", [comment("one"), file("file"), comment("two")]);
    fixture.componentRef.setInput("commentsEditable", false);
    fixture.componentRef.setInput("disabled", true);
    flush();
    const root: HTMLElement = fixture.nativeElement;
    const chip = root.querySelector(".chat-selection-annotations__trigger")!;
    expect(chip.textContent.trim()).toBe("2 comments");
    expect(chip.querySelector(".chat-comment-count-gap")?.textContent).toBe(" ");
    chip.dispatchEvent(new PointerEvent("pointerenter"));
    chip.parentElement!.dispatchEvent(new PointerEvent("pointerenter"));
    flush();
    const items = root.querySelectorAll(
      ".chat-comment-preview__list > .chat-comment-preview__item",
    );
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain("Original comment");
    const buttons = [...root.querySelectorAll<HTMLButtonElement>("li button")];
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Delete comment",
      "Delete comment",
    ]);
    expect([...root.querySelectorAll("button")].filter((button) => !button.disabled)).toEqual([]);
    expect(root.querySelector('[aria-label="Edit comment 1"]')).toBeNull();
  });
});
