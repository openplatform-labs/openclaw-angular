import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { QuestionPrompt } from "@ui/app/question-prompt.ts";
import type {
  QuestionPanelProps,
  QuestionPanelQuestion,
} from "@ui/pages/chat/components/chat-question-types.ts";
import { vi } from "vitest";
import { createGatewayFixture } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { gatewayQuestionPanel } from "../panel/gateway-question";
import { ChatQuestionPanel } from "../views/chat-question-panel";

type Field = HTMLInputElement | HTMLTextAreaElement;

export function gatewayPrompt(overrides: Partial<QuestionPrompt> = {}): QuestionPrompt {
  return {
    id: "question-1",
    questions: [
      {
        questionId: "format",
        header: "Format",
        question: "Which format should I use?",
        options: [
          { label: "Compact", description: "Keep it brief" },
          { label: "Detailed", description: "Include rationale" },
        ],
        isOther: true,
      },
    ],
    sessionKey: "agent:main:main",
    createdAtMs: 1_000,
    expiresAtMs: 62_000,
    status: "pending",
    answeredElsewhere: false,
    localResolutionConfirmed: false,
    locallyExpired: false,
    submitting: false,
    error: null,
    drafts: new Map(),
    revision: 1,
    ...overrides,
  };
}

export function freeTextQuestion(
  overrides: Partial<QuestionPanelQuestion> = {},
): QuestionPanelQuestion {
  return {
    questionId: "value",
    header: "Value",
    question: "Provide a value",
    options: [],
    ...overrides,
  };
}

type Answers = Record<string, string[]>;

/** Test support only. Shows panels one after the other in the same place, as the composer does. */
export function createQuestionPanelPage() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  const gateway = createGatewayFixture();
  const revealed = vi.fn();
  // jsdom has no layout.
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: revealed,
  });
  // SAFETY: the panel reads the gateway, and the config only before an upload.
  const context = { gateway: gateway.gateway } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const flush = () => TestBed.tick();
  const mount = () => TestBed.createComponent(ChatQuestionPanel);
  let fixture = mount();
  const container = document.createElement("div");
  document.body.append(container);
  const place = () => container.append(fixture.nativeElement);
  place();
  const query = <T extends Element = HTMLElement>(selector: string) =>
    container.querySelector<T>(selector);
  const get = <T extends Element = HTMLElement>(selector: string): T => {
    const element = query<T>(selector);
    if (!element) {
      throw new Error(`Nothing matches ${selector}`);
    }
    return element;
  };
  const page = {
    gateway,
    container,
    revealed,
    flush,
    query,
    get,
    draw(next: QuestionPanelProps | null) {
      fixture.componentRef.setInput("props", next);
      flush();
    },
    drawGateway(
      prompt: QuestionPrompt,
      callbacks: {
        onSubmit?: (answers: Answers) => void | Promise<void>;
        onSkip?: () => void | Promise<void>;
      } = {},
    ) {
      let collapsed = false;
      const redraw = () =>
        page.draw(
          gatewayQuestionPanel(prompt, {
            collapsed,
            onCollapsedChange: (next) => {
              collapsed = next;
              redraw();
            },
            onChange: redraw,
            onSubmit: callbacks.onSubmit ?? vi.fn(),
            onSkip: callbacks.onSkip ?? vi.fn(),
          }),
        );
      redraw();
    },
    remount() {
      fixture.destroy();
      fixture = mount();
      place();
    },
    /** What the user does to an element. */
    click(selector: string, index = 0) {
      const element = container.querySelectorAll<HTMLElement>(selector)[index];
      if (!element) {
        throw new Error(`Nothing matches ${selector} (${index})`);
      }
      element.click();
      flush();
    },
    type(selector: string, value: string) {
      const field = get<Field>(selector);
      field.value = value;
      field.dispatchEvent(new InputEvent("input", { bubbles: true }));
      flush();
    },
    press(selector: string, key: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
      get(selector).dispatchEvent(event);
      flush();
      return event;
    },
    remove() {
      fixture.destroy();
      container.remove();
    },
  };
  return page;
}

export type QuestionPanelTestPage = ReturnType<typeof createQuestionPanelPage>;
