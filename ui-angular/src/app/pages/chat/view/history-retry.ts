import { computed, untracked, type Signal } from "@angular/core";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { getChatHistoryLoadState } from "@ui/pages/chat/chat-history-state.ts";
import type { ChatViewElements } from "./chat-view-elements";
import type { ChatViewFrame } from "./chat-view-frame";

registerEnglishCatalog(registerChatSessionEnglish);

export type HistoryFailureNotice = {
  /** `inline`: above the messages that are there. `page`: instead of the transcript. */
  readonly placement: "inline" | "page";
  readonly role: "status" | "alert";
  readonly title: string | undefined;
  readonly body: string;
  /** The reason, for a tooltip. Empty when the gateway gave none. */
  readonly message: string;
  readonly retryLabel: string;
};

/**
 * The history that could not be read, and "try again". That button disappears while the history
 * is read, so its focus moves on: to the conversation, and then to what the read brought.
 */
export function createHistoryRetry(options: {
  frame: ChatViewFrame;
  elements: ChatViewElements;
  /** The conversation is on screen. */
  presented: () => boolean;
}): {
  readonly notice: Signal<HistoryFailureNotice | undefined>;
  readonly transcriptShown: Signal<boolean>;
  retry(action: HTMLButtonElement): void;
  /** On `blur` of the box around the conversation. */
  releaseFrame(event: FocusEvent): void;
} {
  const { frame, elements } = options;
  const { props, historyFailure, transcriptEmpty } = frame;

  const notice = computed((): HistoryFailureNotice | undefined => {
    const failure = historyFailure();
    if (!failure) {
      return undefined;
    }
    const { message } = failure;
    const retryLabel = t("common.retry");
    return transcriptEmpty()
      ? {
          placement: "page",
          role: "alert",
          title: t("chat.historyUnavailableTitle"),
          body: message || t("chat.historyUnavailableBody"),
          message,
          retryLabel,
        }
      : {
          placement: "inline",
          role: "status",
          title: undefined,
          body: message,
          message,
          retryLabel,
        };
  });

  const retry = (action: HTMLButtonElement): void => {
    const { historyState, sessionKey, onRefresh } = untracked(props);
    if (!historyState || getChatHistoryLoadState(historyState).phase !== "failed") {
      return;
    }
    const document = action.ownerDocument;
    const wasFocused = document.activeElement === action;
    const cold = untracked(transcriptEmpty);
    const read = onRefresh();
    if (!read || !wasFocused) {
      return;
    }
    const nextFrame = (run: () => void) => document.defaultView?.requestAnimationFrame(run);
    const isCurrent = () =>
      untracked(() => options.presented() && props().sessionKey === sessionKey);
    let interim: HTMLElement | null = null;
    let settled = false;
    const finish = () => {
      if (settled && interim && document.activeElement === interim && isCurrent()) {
        elements.focusConversation();
      }
    };
    nextFrame(() => {
      if (action.isConnected || document.activeElement !== document.body || !isCurrent()) {
        return;
      }
      if (!cold || settled) {
        elements.focusConversation();
      }
      if (document.activeElement === document.body) {
        interim = elements.frame.read();
        interim?.setAttribute("tabindex", "-1");
        interim?.focus({ preventScroll: true });
        if (interim && document.activeElement === interim) {
          elements.whenTranscriptAppears(finish);
        }
      }
    });
    const settle = () => {
      settled = true;
      nextFrame(finish);
    };
    void read.then(settle, settle);
  };

  return {
    notice,
    transcriptShown: computed(() => notice()?.placement !== "page"),
    retry,
    releaseFrame: ({ target, currentTarget }) => {
      if (target === currentTarget && currentTarget instanceof HTMLElement) {
        elements.whenTranscriptAppears(undefined);
        currentTarget.removeAttribute("tabindex");
      }
    },
  };
}
