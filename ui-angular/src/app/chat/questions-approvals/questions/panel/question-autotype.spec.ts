import { focusChatComposerFromKeydown } from "@ui/pages/chat/chat-pane-shared.ts";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";
import {
  createQuestionPanelPage,
  type QuestionPanelTestPage,
} from "../testing/question-panel-page";

const PANEL = "section.chat-question-panel";
const button = (name: string) => `.chat-question-panel__${name}`;

/** Port of ui/src/pages/chat/components/chat-question-autotype.test.ts. */
describe("typing beside an open question", () => {
  let page: QuestionPanelTestPage;
  let composer: HTMLTextAreaElement;
  let props: QuestionPanelProps;
  let capture: (event: KeyboardEvent) => void;

  beforeEach(() => {
    page = createQuestionPanelPage();
    composer = document.createElement("textarea");
    composer.value = "kept draft";
    page.container.prepend(composer);
    props = {
      model: {
        requestKey: "optional-keyboard",
        title: "Choose a format",
        collapsed: true,
        autoFocus: false,
        nonBlocking: true,
        disabled: false,
        questions: [
          {
            questionId: "format",
            header: "Format",
            question: "Which format?",
            isOther: true,
            options: [{ label: "Compact" }, { label: "Detailed" }],
          },
        ],
        drafts: new Map([["format", { selected: new Set(["Compact"]), freeText: "" }]]),
      },
      onSubmit: vi.fn(),
    };
    capture = (event) => focusChatComposerFromKeydown(page.container, event, composer);
    document.addEventListener("keydown", capture, true);
    page.draw(props);
    composer.focus();
    page.click(button("collapsed-button"));
    expect(document.activeElement).toBe(page.get(PANEL));
  });
  afterEach(() => {
    document.removeEventListener("keydown", capture, true);
    page.remove();
  });

  const update = (model: Partial<QuestionPanelProps["model"]>) =>
    page.draw({ ...props, model: { ...props.model, ...model } });
  const press = (selector: string, key: string) => {
    page.get(selector).focus();
    return page.press(selector, key, { composed: true });
  };
  const chosen = () => [...props.model.drafts.get("format")!.selected];

  it.each([
    [PANEL, "2", "Detailed"],
    ["[data-option-index='0']", "2", "Detailed"],
    [PANEL, "3", "Compact"],
  ])("keeps the advertised key %s/%s in the question", (selector, key, selected) => {
    const event = press(selector, key);
    expect(chosen()).toEqual([selected]);
    expect(document.activeElement).toBe(
      page.get(key === "3" ? ".chat-question-panel__other" : selector),
    );
    expect(event.defaultPrevented).toBe(true);
    expect(composer.value).toBe("kept draft");
  });

  it.each(["disabled", "submitting"] as const)("gives up its keys while %s", (flag) => {
    update({ [flag]: true });
    for (const key of ["2", "3"]) {
      const event = press(PANEL, key);
      expect(document.activeElement).toBe(composer);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(chosen()).toEqual(["Compact"]);
  });

  it.each([
    [PANEL, "a"],
    [PANEL, "0"],
    [PANEL, "9"],
    [".chat-question-panel__other", "2"],
    ["a[href]", "2"],
  ])("leaves the unclaimed key %s/%s to the composer", (selector, key) => {
    update({
      questions: [{ ...props.model.questions[0]!, url: "https://example.test/confirm" }],
    });
    const event = press(selector, key);
    expect(document.activeElement).toBe(
      selector === ".chat-question-panel__other" ? page.get(selector) : composer,
    );
    expect(event.defaultPrevented).toBe(false);
    expect(chosen()).toEqual(["Compact"]);
  });

  it("leaves every key to the composer once it is collapsed", () => {
    page.click(button("collapse"));
    expect(document.activeElement).toBe(page.get(button("collapsed-button")));
    press(button("collapsed-button"), "2");
    expect(document.activeElement).toBe(composer);
    expect(chosen()).toEqual(["Compact"]);
  });

  it("gives up its keys while an answer is on its way", async () => {
    const pending = Promise.withResolvers<void>();
    page.draw({ ...props, onSubmit: () => pending.promise });
    page.click(button("advance"));
    expect(page.get<HTMLButtonElement>("[data-option-index='1']").disabled).toBe(true);
    for (const key of ["2", "3"]) {
      press(PANEL, key);
      expect(document.activeElement).toBe(composer);
    }
    pending.resolve();
    await vi.waitFor(() => {
      page.flush();
      expect(page.get<HTMLButtonElement>("[data-option-index='1']").disabled).toBe(false);
    });
  });

  it("claims only the digits on screen with more than nine options", () => {
    update({
      questions: [
        {
          ...props.model.questions[0]!,
          options: Array.from({ length: 10 }, (_, index) => ({ label: `Option ${index + 1}` })),
        },
      ],
    });
    press(PANEL, "9");
    expect(chosen()).toEqual(["Option 9"]);
    press(PANEL, "0");
    expect(document.activeElement).toBe(composer);
    expect(page.container.querySelectorAll("[data-shortcut]")).toHaveLength(9);
  });
});
