import { subscribeTranscriptScroll } from "@ui/pages/chat/components/chat-transcript-scroll-events.ts";
import { DESKTOP_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { scheduleTextareaHeightAdjustment } from "@ui/pages/chat/components/chat-composer-dom.ts";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";
import { gatewayHello } from "../../../../core/adapters/testing/gateway-fixture";
import {
  createQuestionPanelPage,
  freeTextQuestion,
  gatewayPrompt,
  type QuestionPanelTestPage,
} from "../testing/question-panel-page";
import { gatewayQuestionPanel } from "./gateway-question";

const PANEL = ".chat-question-panel";
const ADVANCE = ".chat-question-panel__advance";
const BACK = ".chat-question-panel__back";
const OTHER = "textarea.chat-question-panel__other";
const PROMPT = ".chat-question-panel__prompt";
const RADIO = '[role="radio"]';

/** The parts of the question panel of ui/src that chat-question-card.test.tsx covers. */
describe("question panel", () => {
  let page: QuestionPanelTestPage;
  const text = (selector: string) => page.get(selector).textContent?.trim();
  const button = (selector: string) => page.get<HTMLButtonElement>(selector);
  const mountSubmission = (prompt = gatewayPrompt()) => {
    const onSubmit = vi.fn();
    page.drawGateway(prompt, { onSubmit });
    return onSubmit;
  };

  beforeEach(() => {
    page = createQuestionPanelPage();
  });
  afterEach(() => page.remove());

  it("shows nothing without a question", () => {
    page.draw(null);
    expect(page.query(PANEL)).toBeNull();
  });

  it("keeps answer sizing on the live transcript without disturbing native editing", async () => {
    const elements = [0, 1, 2].map(() => document.createElement("div"));
    const observed = elements.map(() => vi.fn());
    const stops = elements.map((element, index) =>
      subscribeTranscriptScroll(element, observed[index]!),
    );
    let transcript = elements[0]!;
    const props = gatewayQuestionPanel(gatewayPrompt({ questions: [freeTextQuestion()] }), {});
    page.draw({ ...props, getTranscriptElement: () => transcript });
    const textarea = page.get<HTMLTextAreaElement>("textarea");
    textarea.focus();
    textarea.value = "alpha beta";
    textarea.setSelectionRange(2, 2);
    observed.forEach((observer) => observer.mockClear());
    textarea.dispatchEvent(new InputEvent("input", { bubbles: true }));
    page.flush();
    expect(observed[0]).toHaveBeenCalledWith({ type: "before-resize" });
    expect(document.activeElement).toBe(textarea);
    expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([2, 2]);

    transcript = elements[1]!;
    scheduleTextareaHeightAdjustment(textarea);
    await Promise.resolve();
    expect(observed[1]).toHaveBeenCalledWith({ type: "before-resize" });
    page.draw({ ...props, getTranscriptElement: () => elements[2]! });
    expect(observed[2]).toHaveBeenCalledWith({ type: "before-resize" });
    expect(page.get("textarea")).toBe(textarea);
    stops.forEach((stop) => stop());
  });

  it("steps from single-select to multi-select and preserves array answers", () => {
    const onSubmit = mountSubmission(
      gatewayPrompt({
        questions: [
          {
            questionId: "target",
            header: "Target",
            question: "Where should I send it?",
            options: [{ label: "Chat" }, { label: "File" }],
            isOther: true,
          },
          {
            questionId: "extras",
            header: "Extras",
            question: "Which extras should I include?",
            options: [{ label: "Tests" }, { label: "Docs" }],
            multiSelect: true,
            isOther: true,
          },
        ],
      }),
    );
    expect(page.query('[role="radiogroup"]')).not.toBeNull();
    expect(page.get<HTMLTextAreaElement>(OTHER).placeholder).toBe("Type your own answer here");
    expect(text(".chat-question-panel__progress")).toBe("1/2");
    page.click(RADIO);

    expect(text(PROMPT)).toBe("Which extras should I include?");
    expect(text(".chat-question-panel__progress")).toBe("2/2");
    expect(document.activeElement).toBe(page.get(PANEL));
    expect(page.revealed).toHaveBeenCalledExactlyOnceWith({
      block: "center",
      inline: "nearest",
      container: "nearest",
    });
    page.click(BACK);
    expect(text(PROMPT)).toBe("Where should I send it?");
    page.click(RADIO);
    page.click('[role="checkbox"]', 0);
    page.click('[role="checkbox"]', 1);
    page.type(OTHER, "Metrics");
    expect(text(".chat-question-panel__option--other .chat-question-panel__option-marker")).toBe(
      "✓",
    );
    page.click(ADVANCE);
    expect(onSubmit).toHaveBeenCalledWith({
      target: ["Chat"],
      extras: ["Tests", "Docs", "Metrics"],
    });
  });

  it("shows sent pictures and submits suggested plus several custom entries", () => {
    const onSubmit = mountSubmission(
      gatewayPrompt({
        questions: [
          {
            questionId: "parts",
            header: "Parts",
            question: "Select parts",
            multiSelect: true,
            isOther: true,
            answerFormat: "lines",
            defaultAnswers: ["washer"],
            options: [
              {
                label: "Washer",
                value: "washer",
                thumbnail: "data:image/png;base64,aW1hZ2U=",
                description: "Fits the joint",
              },
              { label: "Bolt" },
            ],
          },
        ],
      }),
    );
    expect(page.container.querySelectorAll(".chat-question-panel__thumbnail")).toHaveLength(2);
    expect(page.get("img").getAttribute("src")).toBe("data:image/png;base64,aW1hZ2U=");
    expect(text('[aria-checked="true"]')).toContain("Washer");
    page.type(OTHER, "custom-spacer\ncustom-gasket");
    page.click(ADVANCE);
    expect(onSubmit).toHaveBeenCalledWith({ parts: ["washer", "custom-spacer", "custom-gasket"] });
  });

  it("does not load remote pictures by itself", () => {
    page.drawGateway(
      gatewayPrompt({
        questions: [
          {
            questionId: "part",
            header: "Part",
            question: "Choose a part",
            presentation: "form",
            options: [{ label: "Washer", thumbnail: "https://example.com/washer.png" }],
          },
        ],
      }),
    );
    expect(page.query("img")).toBeNull();
    const link = page.get<HTMLAnchorElement>(".chat-question-panel__external-image");
    expect(link.href).toBe("https://example.com/washer.png");
    expect(link.textContent).toContain("Washer");
    expect(link.textContent).not.toContain("chat.externalImage");
  });

  it("removes implicit resource selections and never asks for a URI as text", () => {
    const onSubmit = mountSubmission(
      gatewayPrompt({
        questions: [
          {
            questionId: "parts",
            header: "Parts",
            question: "Keep resources",
            presentation: "form",
            multiSelect: true,
            isOther: true,
            allowEmpty: true,
            defaultAnswers: ["Washer"],
            resource: {
              viewId: "mcp-app-form",
              selection: "implicit",
              userOptions: { kind: "file" },
            },
            options: [{ label: "Washer", resourceUri: "cad://parts/washer" }],
          },
        ],
      }),
    );
    expect(page.query("textarea")).toBeNull();
    expect(page.query('input[type="file"]')).not.toBeNull();
    page.click('[aria-label="Remove Washer"]');
    expect(page.query('[data-option-index="0"]')).toBeNull();
    page.click(ADVANCE);
    expect(onSubmit).toHaveBeenCalledWith({ parts: [] });
  });

  it("keeps a stored secret masked and out of the markup, with editable destination hosts", () => {
    const prompt = gatewayPrompt({
      agentId: "release-agent",
      questions: [
        {
          questionId: "api_key",
          header: "API key",
          question: "Provide the deployment API key",
          options: [],
          isSecret: true,
          secretStore: {
            name: "FAKE_DEPLOYMENT_API_KEY",
            kind: "secret",
            allowedHosts: ["api.example.test"],
            reason: "Deploy the approved release",
          },
          secretStoreExisting: { updatedAtMs: Date.now() - 60_000, updatedBy: "release-owner" },
        },
      ],
    });
    const onSubmit = mountSubmission(prompt);
    const { container } = page;
    const hosts = page.get<HTMLInputElement>(".chat-question-panel__hosts");
    const secret = page.get<HTMLInputElement>('input[type="password"]');
    expect(hosts.value).toBe("api.example.test");
    expect(secret.placeholder).toBe("FAKE_DEPLOYMENT_API_KEY");
    expect(secret.labels?.[0]?.textContent).toContain("API key");
    expect(page.query("kbd")).toBeNull();
    for (const part of [
      "release-agent",
      "agent:main:main",
      "Stores FAKE_DEPLOYMENT_API_KEY as Protected secret",
      "Deploy the approved release",
      "Replaces FAKE_DEPLOYMENT_API_KEY — last updated",
      "by release-owner",
    ]) {
      expect(container.textContent).toContain(part);
    }
    page.type(".chat-question-panel__hosts", "api.example.test, uploads.example.test");
    expect(prompt.secretStoreAllowedHostsDraft).toBe("api.example.test, uploads.example.test");

    const fakeSecret = "  fake-secret-value-for-ui-test  ";
    page.type('input[type="password"]', fakeSecret);
    expect(prompt.drafts.get("api_key")?.freeText).toBe(fakeSecret);
    expect(secret.value).toBe(fakeSecret);
    expect(container.innerHTML).not.toContain(fakeSecret);
    page.click('[aria-label="Show secret"]');
    expect(secret.type).toBe("text");
    expect(secret.value).toBe(fakeSecret);
    expect(page.get('[aria-label="Hide secret"]').getAttribute("aria-pressed")).toBe("true");
    expect(container.innerHTML).not.toContain(fakeSecret);
    page.click('[aria-label="Hide secret"]');
    expect(secret.type).toBe("password");
    expect(secret.value).toBe(fakeSecret);
    page.click(ADVANCE);
    expect(onSubmit).toHaveBeenCalledWith({ api_key: [fakeSecret] });
  });

  it("masks secrets again when moving to another question or request", () => {
    const prompt = gatewayPrompt({
      questions: [
        freeTextQuestion({ questionId: "first", isSecret: true }),
        freeTextQuestion({ questionId: "second", isSecret: true }),
      ],
    });
    page.drawGateway(prompt);
    const input = () => page.get<HTMLInputElement>("input");
    page.type("input", "fake-secret-first");
    page.click('[aria-label="Show secret"]');
    expect(input().type).toBe("text");
    page.click(ADVANCE);
    expect(input().type).toBe("password");
    expect(input().value).toBe("");
    page.click(BACK);
    expect(input().type).toBe("password");
    expect(input().value).toBe("fake-secret-first");
    page.click('[aria-label="Show secret"]');
    page.drawGateway(gatewayPrompt({ id: "question-2", questions: prompt.questions }));
    expect(input().type).toBe("password");
    expect(input().value).toBe("");
  });

  it("empties a secret field when the prompt drops its answers", () => {
    const prompt = gatewayPrompt({ questions: [freeTextQuestion({ isSecret: true })] });
    page.drawGateway(prompt);
    page.type("input", "fake-secret");
    // What question-prompt.ts does when a question ends.
    prompt.drafts.clear();
    page.drawGateway(prompt);
    expect(page.get<HTMLInputElement>("input").value).toBe("");
    expect(button(ADVANCE).disabled).toBe(true);
  });

  it.each([
    { field: "text answer", selector: "textarea", isSecret: false },
    { field: "password answer", selector: 'input[type="password"]', isSecret: true },
    { field: "destination hosts", selector: ".chat-question-panel__hosts", isSecret: true },
  ])("keeps the focus in the $field while it is changed", ({ selector, isSecret }) => {
    page.drawGateway(
      gatewayPrompt({
        questions: [
          freeTextQuestion({
            isSecret,
            secretStore: isSecret
              ? { name: "FAKE_API_KEY", kind: "secret", allowedHosts: [] }
              : undefined,
          }),
        ],
      }),
    );
    const input = page.get<HTMLInputElement>(selector);
    input.focus();
    for (const value of ["a", "ab"]) {
      page.type(selector, value);
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe(value);
    }
  });

  it("labels answers without options when the header is empty", () => {
    page.drawGateway(gatewayPrompt({ questions: [freeTextQuestion({ header: "" })] }));
    const input = page.get<HTMLTextAreaElement>("textarea");
    expect(input.labels?.[0]?.textContent).toContain("Answer");
    expect(input.placeholder).toBe("Answer");
  });

  it("shows no destination hosts for a value that the agent can read", () => {
    page.drawGateway(
      gatewayPrompt({
        questions: [
          freeTextQuestion({
            isSecret: true,
            secretStore: { name: "FAKE_ENVIRONMENT_VALUE", kind: "env" },
          }),
        ],
      }),
    );
    expect(page.query('input[type="password"]')).not.toBeNull();
    expect(page.query(".chat-question-panel__hosts")).toBeNull();
    expect(page.container.textContent).toContain(
      "Stores FAKE_ENVIRONMENT_VALUE as Agent-readable environment",
    );
  });

  it("selects by number and submits with Enter", () => {
    const onSubmit = mountSubmission();
    page.press(PANEL, "2");
    expect(page.container.querySelectorAll(RADIO)[1]?.getAttribute("aria-checked")).toBe("true");
    page.press(PANEL, "Enter");
    expect(onSubmit).toHaveBeenCalledWith({ format: ["Detailed"] });
  });

  it("leaves number keys with a modifier to the browser", () => {
    const onSubmit = mountSubmission();
    page.press(PANEL, "2", { ctrlKey: true });
    expect(page.query('[aria-checked="true"]')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("has no shortcut for a free answer without options", () => {
    page.drawGateway(gatewayPrompt({ questions: [freeTextQuestion({ isOther: true })] }));
    expect(page.press(PANEL, "1").defaultPrevented).toBe(false);
  });

  it("moves the focus among radios with the arrow keys and stays on the question", () => {
    page.drawGateway(
      gatewayPrompt({
        questions: [
          ...gatewayPrompt().questions,
          {
            questionId: "confirm",
            header: "Confirm",
            question: "Ready to continue?",
            options: [{ label: "Ready" }],
            isOther: false,
          },
        ],
      }),
    );
    const radios = () => [...page.container.querySelectorAll<HTMLButtonElement>(RADIO)];
    expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1]);
    radios()[0]!.focus();
    page.press(RADIO, "ArrowRight");
    expect(radios().map((radio) => radio.tabIndex)).toEqual([-1, 0]);
    expect(radios()[1]!.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radios()[1]);
    expect(text(PROMPT)).toBe("Which format should I use?");
  });

  it("leaves Ctrl+Enter to an input method that composes", () => {
    const onSubmit = mountSubmission();
    page.type("textarea", "A draft that is not ready");
    const event = page.press("textarea", "Enter", { ctrlKey: true, isComposing: true });
    expect(event.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(page.query('[aria-checked="true"]')).toBeNull();
  });

  it("submits an own answer of several lines with Ctrl+Enter", () => {
    const onSubmit = mountSubmission();
    page.type(OTHER, "Markdown table\nInclude the tradeoffs.");
    page.press(OTHER, "Enter", { ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledWith({ format: ["Markdown table\nInclude the tradeoffs."] });
  });

  it("collapses without an answer and cancels through Skip", () => {
    const onSkip = vi.fn();
    page.drawGateway(gatewayPrompt(), { onSkip });
    page.click(".chat-question-panel__collapse");
    expect(text(".chat-question-panel--collapsed")).toContain("Format");
    expect(onSkip).not.toHaveBeenCalled();
    page.click(".chat-question-panel__collapsed-button");
    expect(document.activeElement).toBe(page.get(PANEL));
    page.click(".chat-question-panel__skip");
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it("collapses by itself when nobody else decides it", () => {
    page.draw(gatewayQuestionPanel(gatewayPrompt(), {}));
    page.click(".chat-question-panel__collapse");
    expect(document.activeElement).toBe(page.get(".chat-question-panel__collapsed-button"));
    page.click(".chat-question-panel__collapsed-button");
    expect(page.query(".chat-question-panel--collapsed")).toBeNull();
  });

  it("takes no focus at first when the question says so, but does when it is opened", () => {
    const props = gatewayQuestionPanel(gatewayPrompt(), {});
    page.draw({ ...props, model: { ...props.model, autoFocus: false } });
    expect(document.activeElement).toBe(document.body);
    page.click(".chat-question-panel__collapse");
    page.click(".chat-question-panel__collapsed-button");
    expect(document.activeElement).toBe(page.get(PANEL));
  });

  it("keeps a typed answer apart from an equal option across remounts", () => {
    const prompt = gatewayPrompt();
    const onSubmit = mountSubmission(prompt);
    page.type(OTHER, "Compact");
    page.remount();
    page.drawGateway(prompt, { onSubmit });
    expect(page.get<HTMLTextAreaElement>(OTHER).value).toBe("Compact");
    expect(page.query('[aria-checked="true"]')).toBeNull();
    page.click(ADVANCE);
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ format: ["Compact"] });
  });

  it("keeps a newer answer locked when an older visit to the same question settles", async () => {
    const older = Promise.withResolvers<void>();
    const newer = Promise.withResolvers<void>();
    const onSubmit = vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    const prompt = gatewayPrompt();
    page.drawGateway(prompt, { onSubmit });
    page.click(RADIO);
    const first = button(ADVANCE);
    first.click();
    first.click();
    page.flush();
    expect(first.disabled).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    page.drawGateway(gatewayPrompt({ id: "another-question" }));
    expect(button(ADVANCE)).not.toBe(first);
    page.drawGateway(prompt, { onSubmit });
    page.click(ADVANCE);
    older.resolve();
    await older.promise;
    await Promise.resolve();
    page.flush();
    expect(button(ADVANCE).disabled).toBe(true);
    newer.reject(new Error("Question submission failed"));
    await vi.waitFor(() => {
      page.flush();
      expect(button(ADVANCE).disabled).toBe(false);
    });
    expect(onSubmit).toHaveBeenCalledTimes(2);
    page.click(ADVANCE);
    expect(onSubmit).toHaveBeenCalledTimes(3);
    expect(onSubmit).toHaveBeenLastCalledWith({ format: ["Compact"] });
  });

  it("shows why an answer was refused, and dismisses it", async () => {
    const prompt = gatewayPrompt();
    const onSubmit = vi.fn(async () => {
      prompt.error = "Question expired";
    });
    page.drawGateway(prompt, { onSubmit });
    page.click(RADIO);
    page.click(ADVANCE);
    await vi.waitFor(() => {
      page.flush();
      expect(button(ADVANCE).disabled).toBe(false);
    });
    page.drawGateway(prompt, { onSubmit });
    expect(text(".chat-question-panel__error")).toContain("Question expired");
    page.click(".chat-question-panel__error-dismiss");
    expect(prompt.error).toBeNull();
    expect(page.query(".chat-question-panel__error")).toBeNull();
  });

  it("opens the desktop of the session that asks, and says when there is none", () => {
    const prompt = gatewayPrompt({
      questions: [
        freeTextQuestion({
          desktop: { source: { kind: "node", nodeId: "mac" } },
          allowEmpty: true,
        }),
      ],
    });
    const onOpenSession = vi.fn();
    const props = () =>
      gatewayQuestionPanel(prompt, { requestedBySession: "Release checks", onOpenSession });
    const opened = vi.fn();
    const listener = (event: Event) => opened((event as CustomEvent<unknown>).detail);
    window.addEventListener(DESKTOP_PANEL_TOGGLE_EVENT, listener);
    page.draw(props());
    expect(button(".chat-question-panel__desktop").disabled).toBe(true);
    page.gateway.publish({ hello: gatewayHello(["desktop.observe"]) });
    page.flush();
    page.click(".chat-question-panel__desktop");
    expect(opened).toHaveBeenCalledExactlyOnceWith({
      open: true,
      requestId: "question-1",
      sessionKey: "agent:main:main",
      environmentId: "node:mac",
    });
    expect(onOpenSession).toHaveBeenCalledOnce();
    window.removeEventListener(DESKTOP_PANEL_TOGGLE_EVENT, listener);
  });
});

const FORMATS = [
  { label: "Compact", value: "compact-id" },
  { label: "Detailed", value: "  detailed-id  " },
  ...Array.from({ length: 11 }, (_, index) => ({
    label: `Format ${index + 3}`,
    value: `format-${index + 3}`,
  })),
];

/** Port of ui/src/pages/chat/components/chat-question-keyboard-values.test.ts. */
describe("keys of the question panel", () => {
  let page: QuestionPanelTestPage;
  const badges = () =>
    [...page.container.querySelectorAll("kbd")].map((badge) => badge.textContent?.trim());
  const mountQuestion = (question: Partial<QuestionPanelProps["model"]["questions"][number]>) => {
    const onSubmit = vi.fn();
    page.draw({
      model: {
        requestKey: "canonical-keyboard",
        title: "Choose a format",
        questions: [freeTextQuestion({ questionId: "format", header: "Format", ...question })],
        collapsed: false,
        disabled: false,
        drafts: new Map(),
      },
      onSubmit,
    });
    return onSubmit;
  };

  beforeEach(() => {
    page = createQuestionPanelPage();
  });
  afterEach(() => page.remove());

  it.each([
    { selector: PANEL, modifier: "ctrlKey" },
    { selector: PANEL, modifier: "metaKey" },
    { selector: '[role="radio"][aria-checked="true"]', modifier: "ctrlKey" },
    { selector: '[role="checkbox"][aria-checked="true"]', modifier: "metaKey" },
    { selector: "textarea", modifier: "ctrlKey" },
    { selector: "textarea", modifier: "metaKey" },
  ])("submits from $selector with $modifier+Enter", ({ selector, modifier }) => {
    const onSubmit = mountQuestion({
      options: FORMATS.slice(0, 2),
      multiSelect: selector.includes("checkbox"),
      isOther: true,
    });
    page.press(PANEL, "2");
    page.get(selector).focus();
    expect(page.press(selector, "Enter", { [modifier]: true }).defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ format: ["  detailed-id  "] });
  });

  it.each([
    { key: "2", value: "  detailed-id  " },
    { key: "5", value: "format-5" },
    { key: "9", value: "format-9" },
    { key: "ArrowRight", value: "  detailed-id  " },
  ])("submits the value of the option selected with $key", ({ key, value }) => {
    const onSubmit = mountQuestion({ presentation: "form", options: FORMATS });
    expect(badges()).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    page.press(key === "ArrowRight" ? RADIO : PANEL, key);
    page.click(ADVANCE);
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ format: [value] });
  });

  it.each([false, true])("respects allowEmpty=%s for the shortcut", (allowEmpty) => {
    const onSubmit = mountQuestion({ allowEmpty });
    expect(page.press(PANEL, "Enter", { ctrlKey: true }).defaultPrevented).toBe(allowEmpty);
    expect(onSubmit.mock.calls).toEqual(allowEmpty ? [[{ format: [] }]] : []);
  });

  it.each([{ allowEmpty: true }, { options: FORMATS, defaultAnswers: ["format-5"] }])(
    "sends nothing with an Enter that was meant for the draft (%o)",
    (question) => {
      const onSubmit = mountQuestion(question);
      expect(document.activeElement).toBe(page.get(PANEL));
      expect(page.press(PANEL, "Enter").defaultPrevented).toBe(false);
      expect(onSubmit).not.toHaveBeenCalled();
      page.press(PANEL, "1");
      if ("options" in question) {
        page.press(PANEL, "Enter");
        expect(onSubmit).toHaveBeenCalledOnce();
      }
    },
  );

  it("leaves links, file fields and buttons to the browser", () => {
    const onSubmit = mountQuestion({
      allowEmpty: true,
      url: "https://example.test/confirm",
      resource: { viewId: "synthetic-form", selection: "implicit", userOptions: { kind: "file" } },
    });
    for (const selector of ["a", "input[type=file]", ".chat-question-panel__collapse", ADVANCE]) {
      page.get(selector).focus();
      for (const keys of [{}, { ctrlKey: true }, { metaKey: true }]) {
        expect(page.press(selector, "Enter", keys).defaultPrevented, selector).toBe(false);
        expect(onSubmit).not.toHaveBeenCalled();
      }
    }
  });

  it("numbers the resources on screen and never brings back a removed one", () => {
    const onSubmit = mountQuestion({
      presentation: "form",
      multiSelect: true,
      allowEmpty: true,
      defaultAnswers: ["kept"],
      resource: { viewId: "synthetic-form", selection: "implicit", userOptions: { kind: "file" } },
      options: [
        { label: "Hidden", value: "hidden", resourceUri: "parts://hidden" },
        { label: "Kept", value: "kept", resourceUri: "parts://kept" },
      ],
    });
    expect(badges()).toEqual(["1"]);
    page.press(PANEL, "1");
    expect(page.query("[data-option-index]")).toBeNull();
    for (const key of ["1", "2"]) {
      expect(page.press(PANEL, key).defaultPrevented).toBe(false);
    }
    page.press(PANEL, "Enter");
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ format: [] });
  });

  it.each([8, 9])("limits the shortcut of an own answer to nine keys (%d options)", (count) => {
    mountQuestion({ isOther: true, options: FORMATS.slice(0, count) });
    const badge = page.query(".chat-question-panel__option--other kbd");
    expect(badge?.textContent?.trim()).toBe(count === 8 ? "9" : undefined);
    page.press(PANEL, "9");
    if (count === 8) {
      expect(document.activeElement).toBe(page.get("textarea"));
    } else {
      expect(page.get('[aria-checked="true"]').textContent).toContain("Format 9");
    }
  });
});
