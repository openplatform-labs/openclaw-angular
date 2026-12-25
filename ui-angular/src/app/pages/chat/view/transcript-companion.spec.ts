import { TestBed } from "@angular/core/testing";
import {
  applyChatPendingInputs,
  getChatPendingInputs,
} from "@ui/pages/chat/chat-pending-inputs.ts";
import {
  getTranscriptState,
  toggleTranscriptSearch,
} from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { describe, expect, it, vi } from "vitest";
import type { PaneChatProps } from "../pane";
import { compileTranscriptSearch } from "../thread-model/chat-transcript-query";
import { openChatView, SESSION_ID, settle } from "./testing/chat-view-fixture";

const failed = {
  role: "custom",
  customType: "run-failed-before-reply",
  display: true,
  timestamp: 1,
  content: "The model is overloaded",
  openclawRunError: { runId: "run-1", summary: "The model is overloaded", summaryAsTitle: true },
  __openclaw: { id: "failure", seq: 1, runId: "run-1" },
};
const messages = [{ role: "user", content: "Hello", timestamp: 0 }, failed];
const runError = { runId: "run-1", summary: "The model is overloaded" };

describe("a search in the conversation", () => {
  /** Finds what the search finds, as the bar above the transcript does. */
  function search(paneId: string, query: string) {
    toggleTranscriptSearch(paneId);
    getTranscriptState(paneId).search.setQuery(compileTranscriptSearch(query));
    TestBed.tick();
  }

  it("keeps the failure of the last run in sight", async () => {
    const { view } = await openChatView({ messages, runError });
    const { companion } = view;
    expect(companion.filtering()).toBe(false);
    expect(companion.pinnedNotice()).toBeUndefined();
    expect(companion.transcriptProps()).toBe(view.frame.transcriptProps());

    search(view.props().paneId, "hello");
    expect(companion.filtering()).toBe(true);
    expect(companion.pinnedNotice()).toMatchObject({
      kind: "notice",
      item: {
        key: "run-failure:run-1",
        text: "The model is overloaded",
        runError: { runId: "run-1" },
        fallbackRunError: undefined,
      },
    });
    expect(companion.transcriptProps().messages).toEqual([messages[0]]);

    toggleTranscriptSearch(view.props().paneId);
    TestBed.tick();
    expect(companion.pinnedNotice()).toBeUndefined();
    expect(companion.transcriptProps().messages).toEqual(messages);
  });

  it("shows a failure that no message records", async () => {
    const { view, show } = await openChatView({ messages: [messages[0]], runError });
    search(view.props().paneId, "hello");
    expect(view.companion.pinnedNotice()?.item).toMatchObject({
      key: "fallback-run-error:run-1",
      runError: undefined,
      fallbackRunError: runError,
    });
    show({ messages: [messages[0]], runError: { summary: "Could not start" } });
    expect(view.companion.pinnedNotice()?.item.key).toBe("fallback-run-error:local");
    show({ messages: [messages[0]], runError: null });
    expect(view.companion.pinnedNotice()).toBeUndefined();
  });

  it("does not repeat a recorded failure beside the transcript of a plugin", async () => {
    const { view, show } = await openChatView({ messages, runError });
    expect(view.companion.replacementNotice()).toBeUndefined();
    show({ messages: [], runError });
    expect(view.companion.replacementNotice()?.item.key).toBe("fallback-run-error:run-1");
  });
});

describe("pages of saved messages", () => {
  it("leads to older ones even when this page shows none", async () => {
    const olderPage = {
      total: 21,
      items: [
        {
          id: "older-visible",
          acceptedAt: 1,
          state: "interrupted" as const,
          message: { role: "user", content: "Older visible input" },
        },
      ],
    };
    const reads: Record<string, unknown>[] = [];
    const { view, host } = await openChatView(
      {},
      {
        handlers: {
          "chat.history": (params) => {
            reads.push(params);
            return {
              messages: [],
              sessionId: SESSION_ID,
              ...("pendingBefore" in params ? { pendingInputs: olderPage } : {}),
            };
          },
        },
      },
    );
    expect(view.companion.savedInputs()).toBeUndefined();
    applyChatPendingInputs(host, { total: 21, items: [], nextBefore: 2 });
    await settle();
    const saved = view.companion.savedInputs();
    expect(saved?.loading).toBe(false);
    expect(saved?.buttons.map(({ page }) => page)).toEqual(["earlier"]);

    saved?.buttons[0]?.run();
    await settle();
    expect(reads.at(-1)).toMatchObject({ pendingBefore: 2 });
    expect(getChatPendingInputs(host)?.page).toMatchObject(olderPage);
    expect(view.companion.savedInputs()?.buttons.map(({ page }) => page)).toEqual(["latest"]);
    expect(view.frame.transcriptProps().pendingInputs?.map(({ id }) => id)).toEqual([
      "older-visible",
    ]);
  });
});

describe("the files of a catalog session", () => {
  type File = NonNullable<PaneChatProps["catalogAttachments"]>[number];

  it("are downloaded one at a time each", async () => {
    let finish = () => {};
    const download = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const file: File = {
      name: "report.pdf",
      mimeType: "application/pdf",
      sizeBytes: 3,
      digest: "2",
    };
    const { view } = await openChatView({
      catalogAttachments: [file],
      onDownloadCatalogAttachment: download,
    });
    const shown = () => view.companion.attachments()[0];
    const running = shown()?.download();
    expect(shown()?.downloading).toBe(true);
    await shown()?.download();
    expect(download).toHaveBeenCalledExactlyOnceWith(file);
    finish();
    await running;
    expect(shown()?.downloading).toBe(false);
  });

  it("include the picture of what it is", async () => {
    const { view, show } = await openChatView({
      catalogPreviewImage: { name: "Preview", mimeType: "image/png", data: "cG5n", digest: "1" },
    });
    expect(view.companion.previewImage()).toEqual({
      url: "data:image/png;base64,cG5n",
      fileName: "Preview",
      mimeType: "image/png",
    });
    show({ catalogPreviewImage: undefined });
    expect(view.companion.previewImage()).toBeUndefined();
  });
});
