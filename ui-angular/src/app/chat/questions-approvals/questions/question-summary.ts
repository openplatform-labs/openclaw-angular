import type { QuestionPrompt } from "@ui/app/question-prompt.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatQuestionPanelEnglish } from "@ui/i18n/locales/en-chat-question-panel.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isChatSendReconnecting } from "@ui/pages/chat/chat-send-presentation.ts";
import { parseGeneratedAsyncAnswer } from "@ui/pages/chat/components/chat-async-question-content.ts";
import type {
  AsyncQuestionPresentation,
  AsyncQuestions,
} from "@ui/pages/chat/components/chat-async-question.types.ts";
import { questionDraftValues } from "@ui/pages/chat/components/chat-question-answer-controls.ts";

registerEnglishCatalog(registerChatQuestionPanelEnglish);
registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatComposerEnglish);

export interface QuestionSummary {
  readonly label: string;
  /** Markdown. */
  readonly message: string | undefined;
  readonly rows: readonly {
    readonly key: string;
    /** Undefined when the message says the same. */
    readonly prompt: string | undefined;
    readonly header: string;
    readonly answer: string;
  }[];
}

function outcome(prompt: QuestionPrompt, question: QuestionPrompt["questions"][number]): string {
  if (prompt.status === "cancelled") {
    return t("chat.questions.skipped");
  }
  if (prompt.status === "expired") {
    return t("chat.questions.expired");
  }
  if (prompt.status === "unavailable") {
    return t("chat.questions.unavailable");
  }
  if (question.isSecret) {
    return t("chat.questions.answered");
  }
  const values = prompt.answers?.answers[question.questionId];
  if (question.allowEmpty && values?.length === 0) {
    return t("chat.questions.leftBlank");
  }
  return (
    values?.join(", ") ||
    t(prompt.answeredElsewhere ? "chat.questions.answeredElsewhere" : "chat.questions.answered")
  );
}

/**
 * What became of a question of the gateway. Null while it waits. Port of
 * ui/src/pages/chat/components/chat-question-summary.tsx.
 */
export function resolveQuestionSummary(prompt: QuestionPrompt): QuestionSummary | null {
  return prompt.status === "pending"
    ? null
    : {
        label: t("chat.questions.summaryLabel"),
        message: prompt.message || undefined,
        rows: prompt.questions.map((question) => ({
          key: question.questionId,
          prompt: question.question === prompt.message ? undefined : question.question,
          header: question.header,
          answer: outcome(prompt, question),
        })),
      };
}

export interface OptionalQuestionSummary {
  /** An answer that cannot be told apart by question. It stands in place of the rows. */
  readonly text: string | undefined;
  readonly rows: readonly { readonly title: string; readonly answer: string }[];
  /** Where the answer is on its way. For a live region. */
  readonly delivery: string | undefined;
  readonly deliveryError: string | undefined;
  readonly retry: { readonly label: string; readonly run: () => void } | undefined;
  /** The conversation went on without an answer. */
  readonly archivedReason: string | undefined;
  /** For an alert. */
  readonly storageError: string | undefined;
  /** Brings the question back above the composer. */
  readonly reopen:
    { readonly label: string; readonly disabled: boolean; readonly run: () => void } | undefined;
}

/**
 * A question that an agent asked while it went on working, in the conversation. Port of
 * ui/src/pages/chat/components/chat-async-question-summary.tsx.
 */
export function resolveOptionalQuestionSummary(
  { itemId, questions }: AsyncQuestions,
  presentation: AsyncQuestionPresentation,
): OptionalQuestionSummary {
  const confirmed = presentation.resolved.get(itemId);
  const queued = confirmed ? undefined : presentation.delivery.get(itemId);
  const draft = confirmed ?? presentation.drafts.get(itemId);
  const answers = queued
    ? parseGeneratedAsyncAnswer({ itemId, questions }, queued.text)
    : draft?.status === "submitted"
      ? draft.answers
      : undefined;
  const reopening = draft?.status === "reopening";
  const dismissed = draft?.status === "skipped" || reopening;
  const archived = presentation.archived.has(itemId);
  const text = queued && !answers ? queued.text : confirmed?.unparsedText;
  const waiting = t(
    reopening
      ? "chat.asyncQuestions.reopening"
      : dismissed
        ? "chat.asyncQuestions.dismissed"
        : archived
          ? "chat.asyncQuestions.archived"
          : "chat.asyncQuestions.inComposer",
  );
  const queueState = queued?.sendState;
  const { retry } = presentation;
  return {
    text: text || undefined,
    rows: questions.map(({ title }, index) => ({
      title,
      answer: answers ? questionDraftValues(answers.get(String(index)), {}).join(", ") : waiting,
    })),
    delivery: confirmed
      ? t("chat.asyncQuestions.sent")
      : queued
        ? t(
            queueState === "failed"
              ? "chat.asyncQuestions.failed"
              : isChatSendReconnecting(queueState, presentation.connected)
                ? "chat.queue.states.waitingForReconnect"
                : queueState === "sending"
                  ? "chat.asyncQuestions.sending"
                  : "chat.asyncQuestions.queued",
          )
        : draft?.status === "submitted"
          ? t("chat.asyncQuestions.awaitingConfirmation")
          : undefined,
    deliveryError: queued?.sendError || undefined,
    retry:
      queued && queueState === "failed" && retry
        ? { label: t("chat.asyncQuestions.retry"), run: () => retry(queued.id) }
        : undefined,
    archivedReason: archived && !dismissed ? t("chat.asyncQuestions.archivedReason") : undefined,
    storageError: dismissed ? presentation.storageError || undefined : undefined,
    reopen:
      archived || dismissed
        ? {
            label: t("chat.questions.answer"),
            disabled: reopening,
            run: () => void presentation.reopen(itemId),
          }
        : undefined,
  };
}
