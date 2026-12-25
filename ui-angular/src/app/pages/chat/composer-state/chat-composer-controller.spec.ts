import { canReloadControlUiDocument } from "@ui/app/document-reload-guard.ts";
import { t } from "@ui/i18n/index.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachPrivateDraftReviewView,
  privateDraftReviews,
} from "../platform/private-composer-recovery-dialog";
import { ChatComposerController } from "./chat-composer-controller";
import { createComposerHost } from "./testing/chat-pane";
import { stubStorage, toastRecorder } from "./testing/composer-page";

const mention = { profileId: "sam", start: 4, end: 8 };
const file = (id: string): ChatAttachment => ({
  id,
  mimeType: "text/plain",
  fileName: `${id}.txt`,
});

let controllers: ChatComposerController[];
beforeEach(() => {
  stubStorage();
  controllers = [];
  return () => {
    for (const controller of controllers) {
      controller.dispose();
    }
    vi.restoreAllMocks();
  };
});

function setup(fields: Partial<ChatPageHost> = {}) {
  const { host: state } = createComposerHost({ fields });
  const changed = vi.fn();
  const controller = new ChatComposerController(changed);
  controllers.push(controller);
  controller.attach(state);
  return { state, controller, changed };
}

it("joins one page state at a time and only once", () => {
  const { state, controller } = setup();
  expect(() => controller.attach(state)).toThrow("already holds");
  controller.persistence.start();
  const { host: next } = createComposerHost();
  controller.attach(next);
  expect(state.canRestoreComposer?.()).toBe(false);
  state.handleChatDraftChange("Old page");
  expect(controller.draftSource.read().draft).toBe("");
  next.handleChatDraftChange("New page");
  expect(controller.draftSource.read().draft).toBe("New page");
  controller.dispose();
  expect(() => controller.attach(state)).toThrow("disposed");
});

it("reports only what a view may show, and nothing after its disposal", () => {
  const { state, controller, changed } = setup();
  const published = vi.fn();
  controller.draftSource.subscribe(published);
  controller.publish();
  expect(published).not.toHaveBeenCalled();
  expect(changed).toHaveBeenCalledOnce();
  state.chatAttachments = [file("a")];
  controller.publish();
  expect(published).toHaveBeenCalledOnce();
  controller.dispose();
  state.composerDraftChanged?.();
  expect(changed).toHaveBeenCalledTimes(2);
});

describe("goal text", () => {
  it("brings back the replaced draft and keeps files added since", () => {
    const { state, controller } = setup({ chatMessage: "Ask @Sam", chatMentions: [mention] });
    state.chatAttachments = [file("before")];
    controller.setGoalDraftMode({
      action: "edit",
      goalId: "goal-a",
      previousDraft: { chatMessage: "Ask @Sam", chatMentions: [mention] },
    });
    expect(state.chatMentions).toEqual([]);
    state.handleChatDraftChange("Goal objective");
    state.chatAttachments = [file("added")];
    controller.setGoalDraftMode(null);
    expect(state.chatGoalDraftMode).toBeNull();
    expect(state.chatMessage).toBe("Ask @Sam");
    expect(state.chatMentions).toEqual([mention]);
    expect(state.chatAttachments.map(({ id }) => id)).toEqual(["before", "added"]);
  });

  it("keeps the text when a new goal is left", () => {
    const { state, controller } = setup();
    controller.setGoalDraftMode({ action: "start" });
    state.handleChatDraftChange("Write rollout notes");
    controller.setGoalDraftMode(null);
    expect(state.chatMessage).toBe("Write rollout notes");
  });
});

describe("attachment reads", () => {
  it("keeps the same callbacks until the reads or the page change", () => {
    const { controller } = setup();
    const first = controller.attachmentControls();
    expect(controller.attachmentControls().onAttachmentsChange).toBe(first.onAttachmentsChange);
    controller.takeAttachmentReads();
    expect(controller.attachmentControls().onAttachmentsChange).not.toBe(first.onAttachmentsChange);
  });

  it("moves running reads to another pane, which receives the finished file", () => {
    const source = setup();
    const target = setup();
    const controls = source.controller.attachmentControls();
    const [entry] = controls.attachmentReads.begin(
      [new File(["text"], "notes.txt", { type: "text/plain" })],
      [],
      controls,
    );
    controls.onPendingReadsChange(1);
    expect(source.controller.draftSource.read().pendingAttachmentReads).toBe(1);

    const reads = source.controller.takeAttachmentReads();
    target.controller.adoptAttachmentReads(reads);
    expect(source.controller.draftSource.read().pendingAttachmentReads).toBe(0);
    expect(target.controller.draftSource.read().pendingAttachmentReads).toBe(1);
    entry?.destination.onAttachmentsChange([entry.attachment]);
    expect(source.state.chatAttachments).toEqual([]);
    expect(target.state.chatAttachments).toHaveLength(1);
    const { readSignal } = reads;
    expect(readSignal.aborted).toBe(false);
    target.controller.dispose();
    expect(readSignal.aborted).toBe(true);
  });
});

describe("page reload", () => {
  const review = () => t("chat.privateDraftReload.review");
  const isPrivate = { selectedChatSessionIncognito: true };

  function blockedReload(fields: Partial<ChatPageHost> = isPrivate) {
    const toasts = toastRecorder();
    const page = setup(fields);
    const reload = vi.fn(async () => true);
    page.state.captureComposerRecoveryReload = () => reload;
    page.state.handleChatDraftChange("Private text");
    return { ...page, toasts, reload };
  }

  it("is free without a private draft and after the page is gone", () => {
    const { state, controller } = setup();
    state.handleChatDraftChange("Saved text");
    expect(canReloadControlUiDocument()).toBe(true);
    state.selectedChatSessionIncognito = true;
    expect(canReloadControlUiDocument()).toBe(false);
    controller.dispose();
    expect(canReloadControlUiDocument()).toBe(true);
  });

  it("waits until the private draft is reviewed and discarded, then runs", async () => {
    const detach = attachPrivateDraftReviewView({});
    const { state, toasts, reload } = blockedReload();
    expect(canReloadControlUiDocument(true)).toBe(false);
    expect(toasts()).toMatchObject([
      { message: t("chat.privateDraftReload.blocked"), actionLabel: review() },
    ]);
    toasts()[0]?.onAction?.();
    await vi.waitFor(() => expect(privateDraftReviews()).toHaveLength(1));
    expect(privateDraftReviews()[0]?.draft.text).toBe("Private text");
    privateDraftReviews()[0]?.finish(true);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(state.chatMessage).toBe("");
    expect(canReloadControlUiDocument()).toBe(true);
    detach();
  });

  it("closes the review when the draft changes and offers it again", async () => {
    const detach = attachPrivateDraftReviewView({});
    const { state, controller, toasts, reload } = blockedReload();
    const reviewing = controller.reviewPrivateDraft();
    await vi.waitFor(() => expect(privateDraftReviews()).toHaveLength(1));
    state.handleChatDraftChange("Private text, continued");
    await reviewing;
    expect(privateDraftReviews()).toEqual([]);
    expect(toasts()).toMatchObject([{ message: t("chat.privateDraftReload.changed") }]);
    expect(state.chatMessage).toBe("Private text, continued");
    expect(reload).not.toHaveBeenCalled();
    detach();
  });

  it("keeps the draft and says so when the review cannot be shown", async () => {
    const { state, controller, toasts } = blockedReload();
    await controller.reviewPrivateDraft();
    expect(toasts()).toMatchObject([{ message: t("chat.privateDraftReload.unavailable") }]);
    expect(state.chatMessage).toBe("Private text");
    expect(canReloadControlUiDocument()).toBe(false);
  });

  it("offers the hidden draft of another private session", async () => {
    const detach = attachPrivateDraftReviewView({});
    const { state, controller } = setup();
    state.chatComposerFallbackByScope = {
      other: {
        incognito: true,
        message: "Hidden text",
        attachments: [],
        sequence: 1,
        storageFailed: false,
      },
    };
    state.handleChatDraftChange("Visible text");
    expect(canReloadControlUiDocument()).toBe(false);
    const reviewing = controller.reviewPrivateDraft();
    await vi.waitFor(() => expect(privateDraftReviews()).toHaveLength(1));
    expect(privateDraftReviews()[0]?.draft.text).toBe("Hidden text");
    privateDraftReviews()[0]?.finish(true);
    await reviewing;
    expect(state.chatComposerFallbackByScope).toEqual({});
    expect(state.chatMessage).toBe("Visible text");
    detach();
  });

  it("is blocked by a queued message being edited", () => {
    const toasts = toastRecorder();
    const { state } = setup();
    const { sessionKey } = state;
    state.chatQueuedEdit = {
      id: "queued",
      gatewayOwner: "gateway",
      sessionKey,
      paneSessionKey: sessionKey,
      draftText: "Queued text",
      attachments: [],
      orderKey: 1,
      revision: 1,
      source: { id: "queued", text: "Queued text", createdAt: 1 },
      sourceWasDurable: true,
    };
    expect(canReloadControlUiDocument(true)).toBe(false);
    expect(toasts()).toMatchObject([{ message: t("chat.queue.reloadBlocked") }]);
    state.chatQueuedEdit = null;
    expect(canReloadControlUiDocument()).toBe(true);
  });
});
