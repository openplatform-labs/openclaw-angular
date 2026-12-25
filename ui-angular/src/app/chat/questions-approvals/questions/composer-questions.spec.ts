import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import {
  createQuestionPromptState,
  disposeQuestionPromptState,
  listQuestionPrompts,
  refreshPendingQuestionsWithRetry,
  setQuestionPromptClient,
  type QuestionPrompt,
} from "@ui/app/question-prompt.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { onTestFinished } from "vitest";
import {
  createPageInjector,
  gatewayClient,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { storeSignal } from "../../../core/state/store-signal";
import { ComposerElement } from "../../../pages/chat/composer-state";
import { createComposerQuestions, type ComposerQuestionsProps } from "./composer-questions";
import { showsComposerProgress } from "./progress-card";
import { gatewayPrompt } from "./testing/question-panel-page";

let paneCount = 0;

function mount(overrides: Partial<ComposerQuestionsProps> = {}, draftText = "") {
  const textarea = document.createElement("textarea");
  document.body.append(textarea);
  onTestFinished(() => textarea.remove());
  const element = new ComposerElement();
  const detach = element.attach(textarea);
  onTestFinished(detach);
  const draft = signal(draftText);
  const props = signal<ComposerQuestionsProps | null>({
    paneId: `questions-${++paneCount}`,
    sessionKey: "agent:main:main",
    currentAgentId: "main",
    connectionEpoch: 1,
    connected: true,
    messages: [],
    queue: [],
    ...overrides,
  });
  const questions = runInInjectionContext(createPageInjector(), () =>
    createComposerQuestions({ props, composer: { draft: draft.asReadonly(), element } }),
  );
  TestBed.tick();
  return {
    questions,
    textarea,
    draft,
    props,
    update(patch: Partial<ComposerQuestionsProps>) {
      props.update((current) => current && { ...current, ...patch });
      TestBed.tick();
    },
    panel() {
      const panel = questions.panel();
      if (!panel) {
        throw new Error("No question is open");
      }
      return panel;
    },
  };
}

const prompt = (id: string, question: string, overrides: Partial<QuestionPrompt> = {}) => {
  const base = gatewayPrompt({ id, message: question, ...overrides });
  return { ...base, questions: base.questions.map((entry) => ({ ...entry, question })) };
};
const asked = (itemId: string, title = "Which audience?") => ({
  role: "assistant",
  openclawAsyncDelivery: { itemId, questions: [{ title }] },
});

describe("questions of the gateway above the composer", () => {
  it("asks one of several questions and goes through them in a circle", () => {
    const first = prompt("first", "Choose a release target");
    const second = prompt("second", "Choose a release format");
    const page = mount({ gatewayQuestionPrompts: [first, second] });
    expect(page.panel().model).toMatchObject({
      requestKey: "first",
      requestPosition: { current: 1, total: 2 },
    });
    expect(page.questions.expanded()).toBe(true);
    page.panel().onNextRequest?.();
    expect(page.panel().model.requestKey).toBe("second");
    page.panel().onNextRequest?.();
    expect(page.panel().model.requestKey).toBe("first");
    page.panel().onPreviousRequest?.();
    expect(page.panel().model.requestKey).toBe("second");
    page.update({ gatewayQuestionPrompts: [first, { ...second, status: "answered" }] });
    expect(page.panel().model).toMatchObject({ requestKey: "first", requestPosition: undefined });
  });

  it("leaves the focus with the draft when a child session asks, and links to it", () => {
    const child = { sessionKey: "agent:main:dashboard:release-checks", agentId: "main" };
    const first = prompt("child-first", "Choose a release target", child);
    const second = prompt("child-second", "Choose a release format", child);
    const onGatewayQuestionSkip = vi.fn();
    const onOpenSessionLink = vi.fn();
    const page = mount({
      gatewayQuestionPrompts: [],
      gatewayQuestionSources: new Map([
        [first.id, "Release checks"],
        [second.id, "Release checks"],
      ]),
      onGatewayQuestionSkip,
      onOpenSessionLink,
    });
    page.textarea.focus();
    page.update({ gatewayQuestionPrompts: [first, second] });
    const { model } = page.panel();
    expect(model).toMatchObject({ requestedBySession: "Release checks", autoFocus: false });
    expect(model.requestedBySessionHref).toContain("release-checks");
    expect(showsComposerProgress(page.panel())).toBe(true);
    expect(page.questions.expanded()).toBe(false);
    page.panel().onOpenSession?.();
    expect(onOpenSessionLink).toHaveBeenCalledExactlyOnceWith(child);
    page.panel().onCollapsedChange?.(true);
    TestBed.tick();
    expect(page.panel().model.collapsed).toBe(true);
    expect(onGatewayQuestionSkip).not.toHaveBeenCalled();
    page.panel().onNextRequest?.();
    TestBed.tick();
    expect(page.panel().model).toMatchObject({ requestKey: second.id, collapsed: false });
    expect(document.activeElement).toBe(page.textarea);
    page.update({ gatewayQuestionPrompts: [] });
    expect(page.questions.panel()).toBeNull();
    expect(document.activeElement).toBe(page.textarea);
  });

  it("gives the focus back to the composer once a question is put away or answered", () => {
    const first = prompt("question-swap", "Choose a release target");
    const next = prompt("question-next", "Choose a release format");
    const page = mount();
    const question = document.createElement("button");
    page.textarea.after(question);
    onTestFinished(() => question.remove());
    page.textarea.focus();
    page.update({ gatewayQuestionPrompts: [first, next] });
    expect(showsComposerProgress(page.panel())).toBe(false);
    question.focus();
    page.panel().onCollapsedChange?.(true);
    TestBed.tick();
    expect(document.activeElement).toBe(page.textarea);
    expect(showsComposerProgress(page.panel())).toBe(true);

    question.focus();
    page.panel().onCollapsedChange?.(false);
    TestBed.tick();
    expect(document.activeElement).toBe(question);
    page.update({ gatewayQuestionPrompts: [] });
    expect(document.activeElement).toBe(page.textarea);
  });

  it("opens a new question over one that was put away", () => {
    const first = prompt("first", "Choose a release target");
    const page = mount({ gatewayQuestionPrompts: [first] });
    page.panel().onCollapsedChange?.(true);
    page.update({ gatewayQuestionPrompts: [first] });
    expect(page.panel().model.collapsed).toBe(true);
    page.update({ gatewayQuestionPrompts: [first, prompt("second", "Choose a format")] });
    // The open one keeps its place; the user goes to the new one.
    expect(page.panel().model).toMatchObject({ requestKey: "first", collapsed: true });
    page.update({ gatewayQuestionPrompts: [prompt("third", "Choose again")] });
    expect(page.panel().model).toMatchObject({ requestKey: "third", collapsed: false });
  });

  it("hides every question where another banner takes the place of the composer", () => {
    const page = mount({ gatewayQuestionPrompts: [prompt("first", "Continue?")] });
    page.update({ disabledBanner: { kind: "composer-replacement", text: "Archived" } });
    expect(page.questions.panel()).toBeNull();
  });

  it("answers with the id of the question, and only where the pane may answer", async () => {
    const onGatewayQuestionSubmit = vi.fn();
    const page = mount({ gatewayQuestionPrompts: [prompt("first", "Continue?")] });
    expect(page.panel().onSubmit).toBeUndefined();
    page.update({ onGatewayQuestionSubmit });
    await page.panel().onSubmit?.({ format: ["Compact"] });
    expect(onGatewayQuestionSubmit).toHaveBeenCalledExactlyOnceWith("first", {
      format: ["Compact"],
    });
  });
});

describe("questions that can wait", () => {
  it.each(["draft", "focus"])("stay small while the user writes (%s)", (editing) => {
    const submit = async () => true;
    const page = mount(
      { onAsyncQuestionSubmit: submit },
      editing === "draft" ? "Keep writing" : "",
    );
    if (editing === "focus") {
      page.textarea.focus();
    }
    const focused = document.activeElement;
    page.update({ messages: [asked("audience")] });
    expect(page.panel().model).toMatchObject({
      nonBlocking: true,
      autoFocus: false,
      collapsed: true,
    });
    page.update({ connectionEpoch: 1 });
    expect(page.panel().model.collapsed).toBe(true);
    expect(document.activeElement).toBe(focused);
    page.update({ onAsyncQuestionSubmit: undefined });
    expect(page.questions.panel()).toBeNull();
    page.update({ onAsyncQuestionSubmit: submit, connectionEpoch: 2 });
    expect(page.panel().model.collapsed).toBe(true);
    page.panel().onCollapsedChange?.(false);
    TestBed.tick();
    expect(page.panel().model.collapsed).toBe(false);
    page.textarea.focus();
    page.update({ connectionEpoch: 3 });
    expect(page.panel().model.collapsed).toBe(false);
    page.textarea.blur();
    page.panel().onCollapsedChange?.(true);
    TestBed.tick();
    expect(document.activeElement).toBe(page.textarea);
  });

  it("open by themselves while nobody writes, and never in place of the progress", () => {
    const page = mount({ messages: [asked("audience")], onAsyncQuestionSubmit: async () => true });
    expect(page.panel().model.collapsed).toBe(false);
    expect(page.questions.expanded()).toBe(false);
    expect(showsComposerProgress(page.panel())).toBe(true);
  });

  it("come after the questions that hold up a run", () => {
    const page = mount({ messages: [asked("audience")], onAsyncQuestionSubmit: async () => true });
    expect(page.panel().model.nonBlocking).toBe(true);
    page.update({ gatewayQuestionPrompts: [prompt("first", "Continue?")] });
    expect(page.panel().model).toMatchObject({
      requestKey: "first",
      requestPosition: { current: 1, total: 2 },
    });
  });

  it("send the answer once and leave when it is on its way", async () => {
    const sent = Promise.withResolvers<boolean>();
    const submit = vi.fn(() => sent.promise);
    const page = mount({ messages: [asked("audience")], onAsyncQuestionSubmit: submit });
    // What createChatView does for each pane.
    getTranscriptState(page.props()!.paneId).transcriptRenderContext.onAsyncQuestionSubmit = submit;
    const answer = page.panel().onSubmit?.({ "0": ["Everyone"] });
    TestBed.tick();
    expect(submit).toHaveBeenCalledExactlyOnceWith(
      "> Which audience?\n\nEveryone",
      "audience",
      undefined,
    );
    expect(page.panel().model.submitting).toBe(true);
    sent.resolve(true);
    await answer;
    TestBed.tick();
    expect(page.questions.panel()).toBeNull();
    expect(page.questions.presentation()?.drafts.get("audience")?.status).toBe("submitted");
  });

  it("come back from the conversation, in front and open", async () => {
    const page = mount({
      messages: [asked("audience"), asked("format", "Which format?")],
      onAsyncQuestionSubmit: async () => true,
    });
    await page.panel().onSkip?.();
    TestBed.tick();
    const skipped = page.questions.presentation();
    expect(page.panel().model.questions[0]?.question).toBe("Which format?");
    expect(skipped?.drafts.get("audience")?.status).toBe("skipped");
    await skipped?.reopen("audience");
    TestBed.tick();
    expect(page.panel().model).toMatchObject({ collapsed: false });
    expect(page.panel().model.questions[0]?.question).toBe("Which audience?");
  });
});

describe("questions after a lost connection", () => {
  const record = (id: string, isSecret = false) => ({
    id,
    questions: [
      {
        questionId: "value",
        header: "Value",
        question: `Value of ${id}?`,
        options: [],
        isSecret,
      },
    ],
    sessionKey: "agent:main:main",
    createdAtMs: 1_000 + ["kept", "token", "elsewhere"].indexOf(id),
    expiresAtMs: Date.now() + 60_000,
    status: "pending",
  });

  function connection() {
    const state = createQuestionPromptState();
    onTestFinished(() => disposeQuestionPromptState(state));
    const prompts = TestBed.runInInjectionContext(() =>
      storeSignal(state, () => listQuestionPrompts(state)),
    );
    const listed = { pending: [record("kept"), record("token", true), record("elsewhere")] };
    const request = vi.fn<RequestHandler>(async (method, params) =>
      method === "question.list"
        ? { questions: listed.pending }
        : {
            question: {
              ...listedQuestion(params),
              status: "answered",
              answers: { answers: { value: ["B"] } },
            },
          },
    );
    const page = mount({ gatewayQuestionPrompts: [] });
    const connect = async (client: GatewayBrowserClient, total: number) => {
      setQuestionPromptClient(state, client);
      refreshPendingQuestionsWithRetry(state, client);
      await vi.waitFor(() => {
        page.update({ gatewayQuestionPrompts: prompts() });
        expect(page.panel().model.requestPosition?.total ?? 1).toBe(total);
      });
    };
    const find = (id: string) => prompts().find((entry) => entry.id === id);
    const write = (id: string, freeText: string) =>
      find(id)?.drafts.set("value", { selected: new Set(), freeText });
    return { state, page, listed, client: gatewayClient(request), request, connect, find, write };
  }
  function listedQuestion(params: unknown) {
    const id = typeof params === "object" && params && "id" in params ? String(params.id) : "";
    return record(id, id === "token");
  }

  it("keeps a half given answer and removes what was answered elsewhere, with its secret", async () => {
    const { state, page, listed, client, connect, find, write } = connection();
    await connect(client, 3);
    write("kept", "Half an answer");
    write("token", "fake-secret");
    setQuestionPromptClient(state, null);
    listed.pending = [record("kept"), record("elsewhere")];
    await connect(client, 2);
    expect(page.panel().model.requestKey).toBe("kept");
    expect(page.panel().model.drafts.get("value")?.freeText).toBe("Half an answer");
    expect(find("token")).toMatchObject({ status: "answered", answeredElsewhere: true });
    expect(find("token")?.drafts.size).toBe(0);
  });

  it("starts over with another gateway or account", async () => {
    const { listed, client, request, connect, page, write } = connection();
    await connect(client, 3);
    write("kept", "Half an answer");
    listed.pending = [record("kept")];
    await connect(gatewayClient(request), 1);
    expect(page.panel().model.requestKey).toBe("kept");
    expect(page.panel().model.drafts.get("value")?.freeText ?? "").toBe("");
  });
});
