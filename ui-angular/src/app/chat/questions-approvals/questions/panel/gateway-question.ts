import type { QuestionPrompt } from "@ui/app/question-prompt.ts";
import { registerChatQuestionsEnglish } from "@ui/i18n/locales/en-chat-questions.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  QuestionPanelOptions,
  QuestionPanelProps,
} from "@ui/pages/chat/components/chat-question-types.ts";

registerEnglishCatalog(registerChatQuestionsEnglish);

/**
 * The panel of a question that the gateway asks. The prompt keeps the answer that is being given,
 * so it survives a remount and a reconnect. Port of createGatewayQuestionPanelProps in
 * ui/src/pages/chat/components/chat-question-card.ts.
 */
export function gatewayQuestionPanel(
  prompt: QuestionPrompt,
  options: QuestionPanelOptions,
): QuestionPanelProps {
  const { onChange, onSubmit, onSkip } = options;
  /** The prompt reports a refused answer; the panel has to know that it is still open. */
  const checked = <Args extends unknown[]>(
    action: ((...args: Args) => void | Promise<void>) | undefined,
  ) =>
    action &&
    (async (...args: Args) => {
      await action(...args);
      if (prompt.status === "pending" && prompt.error) {
        throw new Error(prompt.error);
      }
    });
  return {
    model: {
      requestKey: prompt.id,
      title: t("chat.questions.eyebrow"),
      message: prompt.message,
      questions: prompt.questions,
      agentId: prompt.agentId,
      sessionKey: prompt.sessionKey,
      secretStoreAllowedHostsDraft: prompt.secretStoreAllowedHostsDraft,
      collapsed: options.collapsed ?? false,
      disabled: prompt.status !== "pending",
      submitting: prompt.submitting,
      drafts: prompt.drafts,
      error: prompt.error,
      requestedBySession: options.requestedBySession,
      requestedBySessionHref: options.requestedBySessionHref,
      autoFocus: options.requestedBySession ? false : undefined,
      requestPosition: options.requestPosition,
    },
    onChange,
    onOpenSession: options.onOpenSession,
    onSecretStoreAllowedHostsChange: (allowedHosts) => {
      prompt.secretStoreAllowedHostsDraft = allowedHosts;
      onChange?.();
    },
    onSubmit: checked(onSubmit),
    onSkip: checked(onSkip),
    onDismissError:
      prompt.error && onChange
        ? () => {
            prompt.error = null;
            onChange();
          }
        : undefined,
    onCollapsedChange: options.onCollapsedChange,
    onPreviousRequest: options.onPreviousRequest,
    onNextRequest: options.onNextRequest,
  };
}
