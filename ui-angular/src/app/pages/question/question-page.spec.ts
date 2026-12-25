import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { i18n } from "@ui/i18n/index.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { waitForSettled } from "../agents/state/testing/page-root";
import { type DocumentPage, mountDocument, settle } from "../approval/testing/approval-document";
import { QuestionPageContent } from "./question-page-content";

/** Port of ui/src/pages/question/question-page.test.ts. */

prepareJsdomForCarbon();
prepareJsdomForPopovers();

let setQuestionId: (id: string) => void;
let publishEvent: Awaited<ReturnType<typeof mountDocument>>["publishEvent"];

const answers = { answers: { audience: ["The design team"] } };
const reply = (id = "q1") => ({
  question: {
    id,
    status: "pending",
    createdAtMs: Date.now(),
    expiresAtMs: Date.now() + 60_000,
    questions: [{ questionId: "audience", header: "To", question: id, options: [], isOther: true }],
  },
});

async function mount(request: GatewayRequestHandler, scopes = ["operator.questions"]) {
  const document = await mountDocument(
    QuestionPageContent,
    { questionId: "q1" },
    request,
    gatewayHelloForMethods([], scopes),
  );
  setQuestionId = (id) => document.set("questionId", id);
  publishEvent = document.publishEvent;
  return document;
}

/** The code of the panel loads with the first question. */
const questionPanelIn = (page: DocumentPage) =>
  waitForSettled(() => {
    const panel = page.querySelector(".chat-question-panel");
    expect(panel).not.toBeNull();
    return panel;
  });

const retry = (page: DocumentPage) =>
  page.querySelector<HTMLButtonElement>(".approval-page__state button");
const panelButton = (page: DocumentPage, action: string) =>
  page.querySelector<HTMLButtonElement>(`.chat-question-panel__${action}`)!;

beforeEach(() => i18n.setLocale("en"));
afterEach(() => document.body.replaceChildren());

it.each(["question", "outside"] as const)("restores only question focus (%s)", async (focusAt) => {
  const { page } = await mount(vi.fn().mockResolvedValue(reply()));
  await questionPanelIn(page);
  const input = page.querySelector("textarea")!;
  const outside = document.body.appendChild(document.createElement("button"));
  const target = focusAt === "question" ? input : outside;
  target.focus();

  setQuestionId("");
  await settle();
  await waitForSettled(() => {
    expect(input.isConnected).toBe(false);
    const next = focusAt === "question" ? page.querySelector("#question-page-title") : outside;
    expect(document.activeElement).toBe(next);
  });
  expect(page.textContent).toContain("Unavailable");
});

it("keeps focus on the collapsed standalone question", async () => {
  const { page } = await mount(vi.fn().mockResolvedValue(reply()));
  await questionPanelIn(page);
  const collapse = panelButton(page, "collapse");
  collapse.focus();
  collapse.click();
  await waitForSettled(() =>
    expect(document.activeElement).toBe(panelButton(page, "collapsed-button")),
  );
});

it("keeps safe form Markdown across fields and with the recorded answers", async () => {
  const message =
    'Move **draft.txt**? ![preview](https://example.org/p.png) <img src=x onerror="alert(1)">';
  const fields = [
    {
      questionId: "scope",
      header: "Scope",
      question: "Choose **scope**",
      presentation: "form",
      options: [{ label: "**One**" }],
    },
    {
      questionId: "decision",
      header: "Confirm",
      question: message,
      options: [{ label: "Allow" }, { label: "Decline" }],
    },
  ];
  const request = vi
    .fn()
    .mockResolvedValueOnce({ question: { ...reply().question, message, questions: fields } })
    .mockResolvedValueOnce({
      status: "answered",
      answers: { answers: { scope: ["**One**"], decision: ["Allow"] } },
    });
  const { page } = await mount(request);
  await questionPanelIn(page);
  const expectMessage = () => {
    expect(page.querySelector(".chat-question-message strong")?.textContent).toBe("draft.txt");
    expect(page.textContent?.match(/draft\.txt/g)).toHaveLength(1);
    expect(page.querySelector(".chat-question-message :is(img, [onerror], script)")).toBeNull();
  };
  await waitForSettled(expectMessage);
  expect(page.textContent).toMatch(/Move draft\.txt\?.*Choose scope/s);
  expect(page.querySelector(".chat-question-panel__prompt strong")?.textContent).toBe("scope");
  const first = page.querySelector<HTMLButtonElement>('[role="radio"]')!;
  expect(first.textContent).toContain("**One**");
  first.click();
  await waitForSettled(() =>
    expect(page.querySelector('[role="radio"]')?.textContent).toContain("Allow"),
  );
  expectMessage();
  page.querySelector<HTMLButtonElement>('[role="radio"]')!.click();
  await settle();
  panelButton(page, "advance").click();
  await waitForSettled(() =>
    expect(page.querySelector(".chat-question-summary")?.textContent).toContain("Allow"),
  );
  expectMessage();
});

it("recovers a failed reconnect lookup without losing the typed answer", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply())
    .mockRejectedValueOnce(new Error("temporary transport failure"))
    .mockResolvedValueOnce(reply())
    .mockResolvedValueOnce({ status: "answered", answers });
  const { page, update } = await mount(request);
  await questionPanelIn(page);
  const input = page.querySelector("textarea")!;
  input.value = "The design team";
  input.dispatchEvent(new InputEvent("input", { bubbles: true }));

  update({ phase: "reconnecting" });
  update({ phase: "connected" });
  await waitForSettled(() => expect(retry(page)?.textContent?.trim()).toBe("Retry"));
  retry(page)!.click();
  await settle();
  await questionPanelIn(page);
  expect(page.querySelector("textarea")?.value).toBe("The design team");
  panelButton(page, "advance").click();
  await waitForSettled(() => expect(page.textContent).toContain("Answered"));
  expect(page.querySelector(".chat-question-summary")?.textContent).toContain("The design team");
});

it.each(["coalesce", "retry-id", "retry-client"])("retires stale lookup (%s)", async (change) => {
  const retried = change !== "coalesce";
  const id = change === "retry-client" ? "q1" : "q2";
  const pending = Promise.withResolvers<unknown>();
  const request = vi.fn();
  if (retried) {
    request.mockRejectedValueOnce(new Error("temporary lookup failure"));
  }
  request.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(reply(id));
  const { page, update } = await mount(request);
  if (retried) {
    await waitForSettled(() => expect(retry(page)?.textContent?.trim()).toBe("Retry"));
    retry(page)!.click();
  }
  await waitForSettled(() => {
    expect(page.querySelector(".question-page")?.getAttribute("aria-busy")).toBe("true");
    expect(retry(page)).toBeNull();
    expect(document.title).toContain("Loading");
  });
  if (change !== "retry-client") {
    if (!retried) {
      setQuestionId("intermediate");
    }
    setQuestionId("q2");
  } else {
    update({ client: createTestGatewayClient(async () => reply(id)) });
  }
  await waitForSettled(() => expect(page.textContent).toContain(id));
  await questionPanelIn(page);
  expect(request).toHaveBeenCalledTimes(change === "retry-id" ? 3 : 2);
  expect(request.mock.calls.map(([, params]) => params)).toEqual(
    change === "retry-id"
      ? [{ id: "q1" }, { id: "q1" }, { id: "q2" }]
      : change === "coalesce"
        ? [{ id: "q1" }, { id: "q2" }]
        : [{ id: "q1" }, { id: "q1" }],
  );
  expect(page.querySelector(".question-page")?.getAttribute("aria-busy")).toBe("false");
  pending.reject(new Error("old lookup failed"));
  await settle();
  expect(page.querySelector("textarea")).not.toBeNull();
  expect(retry(page)).toBeNull();
});

it("keeps confirmed missing questions unavailable without a retry", async () => {
  const error = new GatewayRequestError({
    code: "INVALID_REQUEST",
    message: "question not found",
    details: { reason: "QUESTION_NOT_FOUND" },
  });
  const { page } = await mount(vi.fn().mockRejectedValue(error));
  await waitForSettled(() => expect(page.textContent).toContain("Unavailable"));
  expect(retry(page)).toBeNull();
});

it("shows what became of the question while the page is open, and what it cannot ask", async () => {
  const { page } = await mount(vi.fn().mockResolvedValue(reply()));
  await questionPanelIn(page);
  expect(page.querySelector(".question-page")?.getAttribute("data-state")).toBe("pending");
  publishEvent({
    type: "event",
    event: "question.resolved",
    payload: { id: "q2", status: "expired" },
  });
  await settle();
  expect(page.querySelector(".chat-question-panel")).not.toBeNull();
  publishEvent({
    type: "event",
    event: "question.resolved",
    payload: { id: "q1", status: "expired" },
  });
  await settle();
  expect(page.querySelector(".question-page")?.getAttribute("data-state")).toBe("expired");
  expect(page.querySelector("h1")?.textContent).toBe("Expired");
  expect(document.title).toBe("Expired — OpenClaw");
});

it("asks nothing without the permission", async () => {
  const request = vi.fn().mockResolvedValue(reply());
  const { page } = await mount(request, ["operator.read"]);
  expect(page.textContent).toContain("Unavailable");
  expect(request).not.toHaveBeenCalled();
});

it("says that the connection is gone and keeps the question for the next one", async () => {
  const { page, update } = await mount(vi.fn(async () => reply()));
  await questionPanelIn(page);
  update({ phase: "offline" });
  await settle();
  expect(page.querySelector(".approval-page__state")?.textContent).toContain(
    "Reconnect to try again.",
  );
  expect(retry(page)).toBeNull();
  update({ phase: "connected" });
  await questionPanelIn(page);
});
