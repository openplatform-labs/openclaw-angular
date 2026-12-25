import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import type { QuestionGetResult } from "@openclaw/gateway-protocol";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { canUseQuestionPrompts, requestQuestionGateway } from "@ui/app/question-prompt-client.ts";
import {
  cancelQuestionPrompt,
  createQuestionPromptState,
  disposeQuestionPromptState,
  handleQuestionPromptEvent,
  isQuestionNotFoundError,
  listQuestionPrompts,
  setQuestionPromptClient,
  submitQuestionPrompt,
} from "@ui/app/question-prompt.ts";
import { gatewayQuestionPanel } from "../../chat/questions-approvals/questions/panel/gateway-question";

export type QuestionReadState =
  | "loading"
  | "ready"
  /** The connection was lost, or never came to stand. */
  | "connection"
  /** The gateway did not answer. Only this one can be tried again. */
  | "load"
  /** There is no such question for this person. */
  | "unavailable";

/**
 * One question of the gateway with the answer that is being given, which survives a reconnect.
 * Another address or connection retires the read that is under way. Call it in an injection
 * context.
 */
export function createQuestionPage(options: {
  context: Pick<ApplicationContext, "gateway">;
  questionId: () => string;
}) {
  const { context } = options;
  const id = () => untracked(options.questionId);
  const read = signal<QuestionReadState>("loading");
  const revision = signal(0);
  const prompts = createQuestionPromptState(() => revision.update((value) => value + 1));
  const known = () => listQuestionPrompts(prompts).some((prompt) => prompt.id === id());
  let client: GatewayBrowserClient | null = null;
  let operation = 0;

  function fail(state: "connection" | "unavailable") {
    operation += 1;
    read.set(state);
  }

  function followGateway(snapshot: ApplicationGatewaySnapshot) {
    const next = snapshot.phase === "connected" ? snapshot.client : null;
    if (client === next) {
      if (
        !next &&
        (snapshot.lastError ||
          snapshot.phase === "offline" ||
          snapshot.phase === "reload-required" ||
          snapshot.phase === "stopped")
      ) {
        fail("connection");
      }
      return;
    }
    operation += 1;
    client = next;
    setQuestionPromptClient(prompts, canUseQuestionPrompts(snapshot) ? next : null);
    if (next) {
      open();
    } else if (known()) {
      fail("connection");
    }
  }

  function open() {
    const requested = id();
    if (!requested) {
      fail("unavailable");
    } else if (client) {
      void load(client, requested);
    } else {
      operation += 1;
      read.set("loading");
    }
  }

  async function load(source: GatewayBrowserClient, requested: string): Promise<void> {
    if (!canUseQuestionPrompts(context.gateway.snapshot)) {
      fail("unavailable");
      return;
    }
    const generation = ++operation;
    const isCurrent = () => client === source && operation === generation;
    read.set("loading");
    let result: QuestionReadState;
    try {
      const { question } = await requestQuestionGateway(source, "question.get", { id: requested });
      if (!isCurrent()) {
        return;
      }
      result = question.id === requested && accept(question) ? "ready" : "unavailable";
    } catch (error) {
      result = isQuestionNotFoundError(error) ? "unavailable" : "load";
    }
    if (isCurrent()) {
      read.set(result);
    }
  }

  /** Asks the question, and ends it at once when it is over. */
  function accept(question: QuestionGetResult["question"]): boolean {
    const { status } = question;
    const asked = handleQuestionPromptEvent(prompts, {
      event: "question.requested",
      payload: { ...question, status: "pending" },
    });
    if (!asked || status === "pending") {
      return asked;
    }
    const ended = handleQuestionPromptEvent(prompts, {
      event: "question.resolved",
      payload: {
        id: question.id,
        status,
        ...(status === "answered" ? { answers: question.answers } : {}),
      },
    });
    return status !== "answered" || ended;
  }

  effect(() => {
    options.questionId();
    untracked(open);
  });
  effect((onCleanup) => {
    const { gateway } = context;
    const stop = gateway.subscribe(followGateway);
    const stopEvents = gateway.subscribeEvents((event) => {
      if (isRecord(event.payload) && event.payload.id === id()) {
        handleQuestionPromptEvent(prompts, event);
      }
    });
    untracked(() => followGateway(gateway.snapshot));
    onCleanup(() => {
      stop();
      stopEvents();
    });
  });
  inject(DestroyRef).onDestroy(() => {
    operation += 1;
    client = null;
    disposeQuestionPromptState(prompts);
  });

  /** The prompt changes in place, so every publication counts as a change. */
  const prompt = computed(
    () => {
      revision();
      const requested = options.questionId();
      return listQuestionPrompts(prompts).find((candidate) => candidate.id === requested);
    },
    { equal: () => false },
  );
  return {
    read: read.asReadonly(),
    prompt,
    panel: computed(() => {
      const question = prompt();
      return question?.status === "pending"
        ? gatewayQuestionPanel(question, {
            onChange: () => prompts.onChange(),
            onSubmit: (answers) => submitQuestionPrompt(prompts, question.id, answers),
            onSkip: () => cancelQuestionPrompt(prompts, question.id),
          })
        : null;
    }),
    retry: open,
  };
}
