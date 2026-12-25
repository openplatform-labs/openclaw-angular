import type { ChatQueueItem } from "@ui/lib/chat/chat-types.ts";
import { readAsyncQuestions } from "@ui/pages/chat/components/chat-async-question-content.ts";
import { createAsyncQuestionPresentation } from "@ui/pages/chat/components/chat-async-question.ts";
import type {
  AsyncQuestionDraft,
  AsyncQuestions,
} from "@ui/pages/chat/components/chat-async-question.types.ts";
import { resolveOptionalQuestionSummary, resolveQuestionSummary } from "./question-summary";
import { freeTextQuestion, gatewayPrompt } from "./testing/question-panel-page";

describe("question summary", () => {
  const answered = { status: "answered", answers: { answers: { format: ["Compact", "Own"] } } };

  it("is nothing while the question waits", () => {
    expect(resolveQuestionSummary(gatewayPrompt())).toBeNull();
  });

  it.each([
    ["the answers", answered, "Compact, Own"],
    ["skipped", { status: "cancelled" }, "Skipped"],
    ["expired", { status: "expired" }, "Expired"],
    ["not known any more", { status: "unavailable" }, "Unavailable"],
    ["answered without text", { status: "answered" }, "Answered"],
    [
      "answered on another device",
      { status: "answered", answeredElsewhere: true },
      "Answered elsewhere",
    ],
  ] as const)("tells what became of it: %s", (_name, overrides, answer) => {
    // SAFETY: `as const` makes the answers of the first case read-only; nothing writes them.
    const prompt = gatewayPrompt(overrides as Parameters<typeof gatewayPrompt>[0]);
    expect(resolveQuestionSummary(prompt)?.rows).toEqual([
      { key: "format", prompt: "Which format should I use?", header: "Format", answer },
    ]);
  });

  it("never shows a secret, and says when an answer was left blank", () => {
    const summary = resolveQuestionSummary(
      gatewayPrompt({
        status: "answered",
        message: "Provide a value",
        answers: { answers: { token: ["fake-secret"], note: [] } },
        questions: [
          freeTextQuestion({ questionId: "token", isSecret: true }),
          freeTextQuestion({ questionId: "note", question: "Anything else?", allowEmpty: true }),
        ],
      }),
    );
    expect(summary?.message).toBe("Provide a value");
    expect(summary?.rows).toEqual([
      { key: "token", prompt: undefined, header: "Value", answer: "Answered" },
      { key: "note", prompt: "Anything else?", header: "Value", answer: "Left blank" },
    ]);
    expect(JSON.stringify(summary)).not.toContain("fake-secret");
  });
});

type State = Parameters<typeof createAsyncQuestionPresentation>[0];
type Options = Parameters<typeof createAsyncQuestionPresentation>[1];

function transcript(): State {
  return {
    asyncQuestionDrafts: new Map<string, AsyncQuestionDraft>(),
    asyncQuestionRevision: 0,
    transcriptRenderContext: { onAsyncQuestionSubmit: vi.fn(async () => true) },
  };
}

function present(messages: unknown[], state = transcript(), options: Partial<Options> = {}) {
  return createAsyncQuestionPresentation(state, {
    sessionKey: "agent:main:main",
    messages,
    onAsyncQuestionSubmit: state.transcriptRenderContext.onAsyncQuestionSubmit,
    ...options,
  });
}

function asked(
  itemId: string,
  questions: AsyncQuestions["questions"] = [
    { title: "Which audience?", options: ["Engineers", "Everyone"] },
  ],
) {
  return {
    role: "assistant",
    runId: "run-1",
    content: "Which audience?",
    phase: "final_answer",
    openclawAsyncDelivery: { itemId, questions },
  };
}
const read = (message: unknown): AsyncQuestions => {
  const questions = readAsyncQuestions(message);
  if (!questions) {
    throw new Error("Not a question");
  }
  return questions;
};
const done = (runId: string) => ({
  role: "assistant",
  runId,
  phase: "final_answer",
  stopReason: "stop",
  content: "Finished the requested work.",
  __openclaw: { id: `final-${runId}`, runTerminal: true },
});
const savedAnswer = {
  role: "user",
  content: "> Which audience?\n\nEveryone",
  __openclaw: { id: "saved-answer", seq: 2 },
};

/** The parts of ui/src/pages/chat/components/chat-async-question.test.tsx about the summary. */
describe("summary of a question that can wait", () => {
  it("points to the question above the composer", () => {
    const message = asked("audience");
    const summary = resolveOptionalQuestionSummary(read(message), present([message]));
    expect(summary).toMatchObject({
      rows: [{ title: "Which audience?", answer: "Answer above the message box." }],
      delivery: undefined,
      reopen: undefined,
      retry: undefined,
    });
  });

  it("brings an archived question back with its draft", () => {
    const old = asked("old");
    const messages = [old, done("run-1"), done("run-2")];
    const state = transcript();
    present([old], state);
    const draft = { answers: new Map([["0", { selected: new Set<string>(), freeText: "Mine" }]]) };
    state.asyncQuestionDrafts.set("old", draft);
    const summary = resolveOptionalQuestionSummary(read(old), present(messages, state));
    expect(summary.rows[0]?.answer).toContain("No longer pending");
    expect(summary.archivedReason).toBeTruthy();
    expect(summary.reopen).toMatchObject({ label: "Answer", disabled: false });
    summary.reopen?.run();
    const reopened = present(messages, state);
    expect(reopened.pending.map(({ itemId }) => itemId)).toEqual(["old"]);
    expect(state.asyncQuestionDrafts.get("old")).toBe(draft);
  });

  it("follows the delivery, retries what failed, and waits for the saved message", () => {
    const message = asked("question-1");
    const state = transcript();
    const retry = vi.fn();
    const row = (patch: Partial<ChatQueueItem>): ChatQueueItem => ({
      id: "answer-row",
      asyncQuestionItemId: "question-1",
      text: savedAnswer.content,
      createdAt: 1,
      sendState: "waiting-idle",
      ...patch,
    });
    let messages: unknown[] = [message];
    let queue = [row({})];
    const summary = () =>
      resolveOptionalQuestionSummary(
        read(message),
        present(messages, state, { queue, onQueueRetry: retry }),
      );
    expect(summary()).toMatchObject({
      delivery: "Answer queued",
      rows: [{ answer: "Everyone" }],
      retry: undefined,
    });
    queue = [row({ sendState: "failed", sendError: "Synthetic rejection" })];
    const failed = summary();
    expect(failed).toMatchObject({
      delivery: "Answer not sent",
      deliveryError: "Synthetic rejection",
      rows: [{ answer: "Everyone" }],
    });
    failed.retry?.run();
    expect(retry).toHaveBeenCalledExactlyOnceWith("answer-row");
    // A button that is left over from another conversation does nothing.
    const { asyncQuestionScope } = state;
    state.asyncQuestionScope = "another-context";
    failed.retry?.run();
    expect(retry).toHaveBeenCalledTimes(1);
    state.asyncQuestionScope = asyncQuestionScope;

    queue = [row({ sendState: "waiting-reconnect" })];
    expect(summary()).toMatchObject({ delivery: "Waiting for reconnect", retry: undefined });
    queue = [row({ sendState: "sending" })];
    expect(summary().delivery).toBe("Sending answer…");
    queue = [];
    expect(summary().delivery).toBe("Awaiting delivery confirmation");
    messages = [message, savedAnswer];
    expect(summary()).toMatchObject({ delivery: "Answer sent", rows: [{ answer: "Everyone" }] });
  });

  it.each([1, 2])("shows a saved answer after a reload and a reconnect (epoch %d)", (epoch) => {
    const message = asked("old-question");
    const presentation = present([message, savedAnswer], transcript(), {
      connectionEpoch: epoch,
      onAsyncQuestionSubmit: undefined,
    });
    expect(presentation.pending).toEqual([]);
    expect(resolveOptionalQuestionSummary(read(message), presentation).rows[0]?.answer).toBe(
      "Everyone",
    );
  });

  it("shows an answer as it is when it cannot be told apart by question", () => {
    const message = {
      ...asked("ambiguous", [{ title: "First?" }, { title: "Second?" }]),
      __openclaw: { id: "question-source", seq: 1 },
    };
    const text = "Edited in the outbox: use my earlier details.";
    const answer = {
      role: "user",
      content: text,
      __openclaw: { id: "saved-answer", seq: 2, replyToId: "question-source" },
    };
    const summary = resolveOptionalQuestionSummary(read(message), present([message, answer]));
    expect(summary).toMatchObject({ text, delivery: "Answer sent" });
  });

  it("offers a dismissed question again", async () => {
    const message = asked("audience");
    const state = transcript();
    const presentation = present([message], state);
    await presentation.dismiss("audience");
    const summary = resolveOptionalQuestionSummary(read(message), present([message], state));
    expect(summary.reopen).toMatchObject({ disabled: false });
    expect(summary.archivedReason).toBeUndefined();
    expect(summary.rows[0]?.answer).not.toBe("Answer above the message box.");
  });
});
