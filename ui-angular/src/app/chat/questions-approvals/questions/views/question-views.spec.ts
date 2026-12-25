import { TestBed } from "@angular/core/testing";
import type { QuestionPrompt } from "@ui/app/question-prompt.ts";
import type { ChatQueueItem } from "@ui/lib/chat/chat-types.ts";
import { readAsyncQuestions } from "@ui/pages/chat/components/chat-async-question-content.ts";
import { createAsyncQuestionPresentation } from "@ui/pages/chat/components/chat-async-question.ts";
import type { AsyncQuestionDraft } from "@ui/pages/chat/components/chat-async-question.types.ts";
import { createGatewayFixture } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { renderView } from "../../testing/view-page";
import { gatewayQuestionPanel } from "../panel/gateway-question";
import { gatewayPrompt } from "../testing/question-panel-page";
import { AsyncQuestionSummary } from "./async-question-summary";
import { ChatQuestionSummary } from "./chat-question-summary";
import { ComposerQuestionDock } from "./composer-question-dock";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

function panel(prompt: QuestionPrompt) {
  const onSubmit = vi.fn();
  const onSkip = vi.fn();
  const props = gatewayQuestionPanel(prompt, {
    collapsed: false,
    onCollapsedChange: vi.fn(),
    onChange: vi.fn(),
    onSubmit,
    onSkip,
  });
  return { props, onSubmit, onSkip };
}

/** Port of chat-question-card.test.ts, without what the specs of the panel cover. */
describe("question above the composer", () => {
  it("loads its panel, says that it waits, and answers nothing by itself", async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: APPLICATION_CONTEXT, useValue: { gateway: createGatewayFixture().gateway } },
      ],
    });
    const draft = document.createElement("textarea");
    document.body.append(draft);
    draft.focus();
    const first = panel(gatewayPrompt());
    const page = await renderView(ComposerQuestionDock, { panel: first.props });
    const shown = page.get("openclaw-chat-question-panel");
    expect(page.text(shown)).toContain("Which format should I use?");
    // It takes the focus as a whole, on none of its buttons and options.
    const focused = document.activeElement;
    expect(focused?.getAttribute("role")).toBe("group");
    focused?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(first.onSubmit).not.toHaveBeenCalled();
    expect(first.onSkip).not.toHaveBeenCalled();

    const next = panel(gatewayPrompt({ id: "question-2" }));
    await page.set({ panel: next.props });
    expect(page.get("openclaw-chat-question-panel")).not.toBe(shown);
    await page.set({ panel: null });
    expect(page.query(".agent-chat__question-dock")).toBeNull();
    draft.remove();
  });
});

describe("questions in the conversation", () => {
  it("tells what became of a question, and nothing while it waits", async () => {
    const page = await renderView(ChatQuestionSummary, { prompt: gatewayPrompt() });
    expect(page.query(".chat-question-summary")).toBeNull();
    await page.set({
      prompt: gatewayPrompt({
        status: "answered",
        answers: { answers: { format: ["Compact"] } },
      }),
    });
    expect(page.text(page.get(".chat-question-summary__line"))).toBe("Format: Compact");
    expect(page.get(".chat-question-summary").getAttribute("aria-label")).toBeTruthy();
  });

  it("follows the answer to a question that the agent did not wait for", async () => {
    const message = {
      role: "assistant",
      runId: "run-1",
      content: "Which audience?",
      phase: "final_answer",
      openclawAsyncDelivery: {
        itemId: "audience",
        questions: [{ title: "Which audience?", options: ["Engineers", "Everyone"] }],
      },
    };
    const questions = readAsyncQuestions(message);
    const state = {
      asyncQuestionDrafts: new Map<string, AsyncQuestionDraft>(),
      asyncQuestionRevision: 0,
      transcriptRenderContext: { onAsyncQuestionSubmit: vi.fn(async () => true) },
    };
    const retry = vi.fn();
    const present = (queue: ChatQueueItem[] = []) =>
      createAsyncQuestionPresentation(state, {
        sessionKey: "agent:main:main",
        messages: [message],
        onAsyncQuestionSubmit: state.transcriptRenderContext.onAsyncQuestionSubmit,
        queue,
        onQueueRetry: retry,
      });
    const page = await renderView(AsyncQuestionSummary, { questions, presentation: present() });
    const status = page.get(".chat-question-summary__announcement");
    expect(status.getAttribute("role")).toBe("status");
    expect(page.text(status)).toBe("Which audience?Answer above the message box.");
    expect(page.query("button")).toBeNull();

    const failed: ChatQueueItem = {
      id: "answer-row",
      asyncQuestionItemId: "audience",
      text: "> Which audience?\n\nEveryone",
      createdAt: 1,
      sendState: "failed",
      sendError: "Synthetic rejection",
    };
    await page.set({ presentation: present([failed]) });
    expect(page.get(".chat-question-summary__announcement")).toBe(status);
    expect(page.text(status)).toBe("Which audience?Everyone");
    expect(page.text(page.get(".chat-question-summary__delivery"))).toContain(
      "Synthetic rejection",
    );
    expect(document.activeElement).toBe(document.body);
    expect(retry).not.toHaveBeenCalled();
    await page.click(page.get(".chat-question-summary__delivery button"));
    expect(retry).toHaveBeenCalledExactlyOnceWith("answer-row");
  });
});
