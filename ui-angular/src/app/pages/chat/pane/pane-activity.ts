import { computed, untracked, type Signal } from "@angular/core";
import { CHAT_RUN_ACTIVITY_CHANGED_EVENT } from "@ui/pages/chat/chat-history-events.ts";
import { subscribeChatOutboxQueue } from "@ui/pages/chat/chat-outbox-queue.ts";
import { QUEUED_EDIT_RETENTION_CHANGE_EVENT } from "@ui/pages/chat/chat-page-retained-sessions.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { activeChatRunStartupStatus } from "@ui/pages/chat/chat-run-startup.ts";
import { isChatRunWorking } from "@ui/pages/chat/chat-run-working.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import { subscribeQueuedMessageEdit } from "@ui/pages/chat/queued-message-edit.ts";
import { hasDirectSessionRun } from "@ui/pages/chat/run-lifecycle.ts";
import type { ChatPaneRunActivity } from "../../../chat/contracts/chat-pane";

export interface PaneActivity {
  /** What the pane's session does. Null while there is no connection. */
  readonly runActivity: Signal<ChatPaneRunActivity | null>;
  /** Compares with what was announced last and dispatches the page events that are due. */
  announce(): void;
  dispose(): void;
}

const sameActivity = (left: ChatPaneRunActivity | null, right: ChatPaneRunActivity | null) =>
  left?.client === right?.client &&
  left?.agentId === right?.agentId &&
  left?.working === right?.working &&
  left?.completion === right?.completion;

function readRunActivity(host: ChatPageHost): ChatPaneRunActivity | null {
  if (!host.connected) {
    return null;
  }
  return {
    client: host.client,
    agentId: resolveChatAgentId(host),
    working: isChatRunWorking({
      runActive: hasDirectSessionRun(host),
      queue: host.chatQueue,
      runStatus: host.chatRunStatus,
      sessionKey: host.sessionKey,
      startupStatus: activeChatRunStartupStatus(host.chatRunStartup),
    }),
    completion: host.chatRunStatus,
  };
}

/**
 * Tells the surroundings of a pane, in the call that changed it, that its run started or ended and
 * that it holds an edit of a queued message. The page keeps such a pane when it would drop others.
 */
export function createPaneActivity(
  host: ChatPageHost,
  element: Pick<HTMLElement, "dispatchEvent">,
): PaneActivity {
  let announced: ChatPaneRunActivity | null = null;
  let holdsEdit = false;
  const announce = () =>
    untracked(() => {
      if (Boolean(host.chatQueuedEdit) !== holdsEdit) {
        holdsEdit = !holdsEdit;
        element.dispatchEvent(new Event(QUEUED_EDIT_RETENTION_CHANGE_EVENT, { bubbles: true }));
      }
      const activity = readRunActivity(host);
      if (!sameActivity(activity, announced)) {
        announced = activity;
        element.dispatchEvent(new Event(CHAT_RUN_ACTIVITY_CHANGED_EVENT, { bubbles: true }));
      }
    });
  const stops = [
    chatRunPresentation(host).subscribeNonText(announce),
    subscribeChatOutboxQueue(host, announce),
    subscribeQueuedMessageEdit(host, announce),
  ];
  return {
    runActivity: computed(() => readRunActivity(host), { equal: sameActivity }),
    announce,
    dispose() {
      for (const stop of stops) {
        stop();
      }
    },
  };
}
