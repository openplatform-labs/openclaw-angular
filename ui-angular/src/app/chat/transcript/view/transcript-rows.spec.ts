import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { resetThreadPresentation } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import type { RealtimeTalkConversationEntry } from "@ui/pages/chat/talk/conversation-state.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  simulateTranscriptLayout,
  type TranscriptLayoutSimulation,
} from "../engine/testing/transcript-layout";
import type { TranscriptProps } from "../engine/transcript-props";
import { mountThreadPane, renders, threadMessage, threadViews } from "./testing/thread-pane";

let page: TranscriptLayoutSimulation;
beforeEach(() => {
  page = simulateTranscriptLayout();
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: [threadViews] });
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  page.restore();
  resetThreadPresentation();
  resetChatThreadState();
});

async function mount(props: Partial<TranscriptProps>) {
  const pane = mountThreadPane({ props });
  await page.settle();
  return {
    ...pane,
    kinds: () =>
      [...pane.scroller.querySelectorAll<HTMLElement>("[data-kind]")].map(
        (row) => row.dataset["kind"],
      ),
  };
}

const session = (extra: Partial<NonNullable<TranscriptProps["selectedSession"]>>) => ({
  key: "agent:main:main",
  kind: "direct" as const,
  updatedAt: 1,
  ...extra,
});

describe("rows that are not messages", () => {
  it("puts spoken words after the message they followed, until they are in the transcript", async () => {
    const entries = signal<readonly RealtimeTalkConversationEntry[]>([
      {
        id: "spoken",
        role: "user",
        text: "and one",
        isStreaming: true,
        transcriptId: "entry-9",
        afterMessageId: "entry-2",
      },
      { id: "last", role: "assistant", text: "at the end", isStreaming: true },
    ]);
    const { texts, patch, props, kinds } = await mount({
      readRealtimeTalkConversation: () => entries(),
    });
    const order = ["question 1", "answer 2", "and one", "question 3"];
    expect(texts().slice(0, 4)).toEqual(order);
    expect(texts().at(-1)).toBe("at the end");
    expect(kinds().filter((kind) => kind === "realtime")).toHaveLength(2);

    const before = new Map(renders);
    entries.update(([first, last]) => [{ ...first!, text: "and one more" }, last!]);
    await page.settle();
    expect(texts()[2]).toBe("and one more");
    const changed = [...renders].filter(([key, count]) => count !== before.get(key));
    expect(changed.every(([key]) => key.startsWith("realtime-talk"))).toBe(true);

    patch({ messages: [...props().messages, threadMessage("user", "and one more", 9)] });
    await page.settle();
    expect(texts().filter((text) => text === "and one more")).toHaveLength(1);
    expect(texts()[2]).toBe("question 3");
  });

  it("says what the session waits for and who is typing", async () => {
    const { kinds, patch } = await mount({
      selectedSession: session({ yieldWaitReasons: ["background-command", "message"] }),
      typingActors: [{ id: "ada", label: "Ada" }],
    });
    expect(kinds().slice(-3)).toEqual(["status", "status", "typing"]);
    patch({ runActive: true, runWorking: true, runId: "run", typingActors: [] });
    await page.settle();
    expect(kinds()).not.toContain("status");
    expect(kinds()).not.toContain("typing");
  });

  it("folds the work of a finished run, and shows it when the reader asks", async () => {
    const run = { seq: 2, runId: "run-1" };
    // Only the work of these models is folded, and only in a session of the dashboard.
    const model = { provider: "openai", model: "gpt-5" };
    const tool = {
      ...model,
      role: "assistant",
      content: [{ type: "toolCall", id: "call-1", name: "exec", arguments: { command: "ls" } }],
      timestamp: 2000,
      __openclaw: { ...run, id: "entry-2" },
    };
    const result = {
      role: "toolResult",
      toolCallId: "call-1",
      toolName: "exec",
      content: [{ type: "text", text: "file" }],
      timestamp: 3000,
      __openclaw: { ...run, id: "entry-3", seq: 3 },
    };
    const answer = threadMessage("assistant", "done", 4, {
      __openclaw: { ...run, id: "entry-4", seq: 4 },
      stopReason: "stop",
      ...model,
    });
    const sessionKey = "agent:main:dashboard:one";
    const { kinds, texts, scroller } = await mount({
      sessionKey,
      showToolCalls: true,
      messages: [threadMessage("user", "list", 1), tool, result, answer],
    });
    expect(kinds()).toEqual(["group", "frame"]);
    expect(texts()).toEqual(["list", "done"]);
    const work = () => scroller.querySelector<HTMLButtonElement>(".work")!;
    for (const expanded of ["true", "false"]) {
      expect(work().getAttribute("aria-expanded")).not.toBe(expanded);
      work().click();
      await page.settle();
      expect(work().getAttribute("aria-expanded")).toBe(expanded);
    }
  });
});
