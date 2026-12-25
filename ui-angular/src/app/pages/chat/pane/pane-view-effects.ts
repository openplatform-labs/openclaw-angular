import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import { refreshSenderAgentAvatars } from "@ui/pages/chat/chat-avatar.ts";
import { CHAT_ROUTE_READY_EVENT } from "@ui/pages/chat/chat-history-events.ts";
import {
  dismissThreadPortals,
  getTranscriptState,
  isThreadPresentationFocused,
} from "@ui/pages/chat/components/chat-thread-interactions.ts";
import type { ChatPaneInputSignals } from "../../../chat/contracts/chat-pane";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { Transcript } from "../../../chat/transcript/engine";
import { createTimeout } from "../../../core/adapters/timers";
import type { PanePresentation } from "./pane-presentation";
import type { PaneReplyNavigation } from "./pane-reply-navigation";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

/** What the pane does to its view after a render, on request or because the state changed. */
export interface PaneViewEffects {
  /** The page asked for focus. Waits for the composer if it is not on screen yet. */
  requestFocus(): void;
  /** The page no longer asks for it. */
  dropFocusRequest(): void;
  /** Goes back to the message that the address names, after the reads of the pane resumed. */
  openRouteMessage(): void;
  /** The pane is hidden. */
  clearAttention(): void;
}

const ATTENTION_CLASS = "agent-chat__input--prefill-attention";
const ATTENTION_MS = 600;

/** Port of `afterRender` in ui/src/pages/chat/chat-pane-lifecycle.ts and of what it calls. */
export function createPaneViewEffects(options: {
  element: HTMLElement;
  inputs: Pick<
    ChatPaneInputSignals,
    "presentationId" | "draft" | "routeMessageId" | "routeResolutionPending"
  >;
  state: PaneState;
  facts: PaneSessionFacts;
  presentation: PanePresentation;
  transcript: Transcript;
  replies: PaneReplyNavigation;
  panels: Pick<PanePanels, "isSlotShown" | "layout">;
}): PaneViewEffects {
  const { element, inputs, facts, presentation, transcript, replies, panels } = options;
  const { host, run, composer, active, presented, alive } = options.state;
  const presentationId = untracked(inputs.presentationId);

  // The page shows its content once a pane has a composer.
  let reported = false;
  effect(() => {
    if (composer.element.current() && !reported) {
      reported = true;
      element.dispatchEvent(new Event(CHAT_ROUTE_READY_EVENT, { bubbles: true, composed: true }));
    }
  });

  let attention: HTMLElement | undefined;
  const clearAttention = () => {
    attentionEnd.cancel();
    attention?.classList.remove(ATTENTION_CLASS);
    attention = undefined;
  };
  const attentionEnd = createTimeout(clearAttention);
  const showAttention = () => {
    const input = composer.element.textarea?.closest<HTMLElement>(".agent-chat__input");
    if (input) {
      clearAttention();
      // Starts the animation over when the class was there a moment ago.
      void input.offsetWidth;
      input.classList.add(ATTENTION_CLASS);
      attention = input;
      attentionEnd.schedule(ATTENTION_MS);
    }
  };
  const focusRequested = signal(false);
  effect(() => {
    if (focusRequested() && composer.element.current()) {
      untracked(() => {
        focusRequested.set(false);
        composer.element.focus();
        if (inputs.draft()) {
          showAttention();
        }
      });
    }
  });

  effect(() =>
    presentation
      .transcriptAnnouncement()
      ?.setAttribute("aria-live", active() && presented() ? "polite" : "off"),
  );
  effect(() =>
    presentation.setConversationVisible(panels.isSlotShown("conversation", panels.layout())),
  );

  // An archived session loses its controls, so the focus that was on one goes to the transcript.
  let wasArchived: boolean | undefined;
  effect(() => {
    const archived = facts.archived();
    if (archived && wasArchived === false) {
      const focused = isThreadPresentationFocused(presentationId, element);
      void presentation.awaitDomCommit().then((committed) => {
        if (committed && untracked(facts.archived)) {
          dismissThreadPortals(presentationId, element);
          if (focused) {
            untracked(transcript.scrollElement)?.focus({ preventScroll: true });
          }
        }
      });
    }
    wasArchived = archived;
  });

  effect(() => {
    run.nonText();
    void [host.agentsList, host.sessionKey, host.assistantAgentId, host.connected, host.client];
    untracked(() => void refreshSenderAgentAvatars(host));
  });
  // A search that ran out of loaded messages goes on when the conversation is on screen again.
  effect(() => {
    if (presentation.conversationPresented()) {
      untracked(() => void getTranscriptState(presentationId).search.resumeEarlierHistory?.());
    }
  });
  effect(() => {
    run.load();
    run.nonText();
    presentation.documentVisible();
    void [host.client, host.connected, host.currentSessionId];
    const ready = presentation.conversationPresented() && !inputs.routeResolutionPending();
    if (ready && host.sessionKey.endsWith(":dashboard:welcome")) {
      void import("@ui/pages/chat/chat-welcome-start.ts").then(({ startPresentedWelcome }) =>
        untracked(() =>
          startPresentedWelcome(
            host,
            alive,
            () => presentation.conversationPresented() && !inputs.routeResolutionPending(),
          ),
        ),
      );
    }
  });

  // The address names a message: opens it once the transcript can be scrolled to it.
  const routeMessage = computed(() => {
    const messageId = inputs.routeMessageId();
    run.nonText();
    return messageId &&
      presented() &&
      run.load().phase === "committed" &&
      (transcript.positionSettled() ||
        host.chatMessages.length === 0 ||
        replies.access()?.navigationId === messageId)
      ? messageId
      : undefined;
  });
  effect(() => {
    const messageId = routeMessage();
    if (messageId) {
      void replies.open(messageId, new URL(window.location.href));
    }
  });

  inject(DestroyRef).onDestroy(clearAttention);

  return {
    requestFocus: () => focusRequested.set(true),
    dropFocusRequest: () => focusRequested.set(false),
    clearAttention,
    openRouteMessage: () =>
      untracked(() => {
        const messageId = inputs.routeMessageId();
        if (
          messageId &&
          run.load().phase === "committed" &&
          !run.older.error() &&
          presentation.documentVisible()
        ) {
          void replies.open(messageId, new URL(window.location.href));
        }
      }),
  };
}
