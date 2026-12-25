import { computed, DestroyRef, inject, untracked, type Signal } from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { invitedSessionAccess } from "@ui/app/operator-access.ts";
import type { ChatQueueItem, HumanMention } from "@ui/lib/chat/chat-types.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { chatOutboxOwner } from "@ui/pages/chat/chat-outbox-owner.ts";
import { subscribeChatOutboxQueue } from "@ui/pages/chat/chat-outbox-queue.ts";
import {
  getChatPendingInputs,
  loadChatPendingInputs,
  mutateChatPendingInput,
} from "@ui/pages/chat/chat-pending-inputs.ts";
import { parkedChatQueueRows, setChatQueuePaused } from "@ui/pages/chat/chat-queue-pause.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { clearChatQueue, resumeChatQueue } from "@ui/pages/chat/chat-send-actions.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import {
  activeQueuedMessageEdit,
  subscribeQueuedMessageEdit,
} from "@ui/pages/chat/queued-message-edit.ts";
import { hasDirectSessionRun } from "@ui/pages/chat/run-lifecycle.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { storeSignal } from "../../../core/state/store-signal";
import { chatInputDisplay, pendingInputId, type ChatInputDisplay } from "./chat-input-display";

export type ChatPendingInputs = NonNullable<ReturnType<typeof getChatPendingInputs>>;
export type ChatQueuedEdit = NonNullable<ReturnType<typeof activeQueuedMessageEdit>>;

/** What the current connection, session and role allow. An action that is not allowed does nothing. */
export interface ChatOutboxCapabilities {
  readonly retry: boolean;
  readonly resume: boolean;
  /** Also needs a running turn. */
  readonly steer: boolean;
  readonly move: boolean;
  readonly edit: boolean;
  readonly dismissPendingInput: boolean;
  /** Input the running turn holds can be delivered to it now. */
  readonly steerNow: boolean;
}

export interface ChatOutboxView {
  readonly queue: Signal<readonly ChatQueueItem[]>;
  /** Ids of rows that wait because the queue is paused. */
  readonly parked: Signal<ReadonlySet<string>>;
  readonly queuedEdit: Signal<ChatQueuedEdit | null>;
  /**
   * Input held by the Gateway for this session. The object is updated in place, so read its
   * fields where you read this signal and do not cache it.
   */
  readonly pendingInputs: Signal<ChatPendingInputs | undefined>;
  /** What to show: each message once, without rows that are being dismissed. */
  readonly display: Signal<ChatInputDisplay>;
  readonly can: Signal<ChatOutboxCapabilities>;
}

export interface ChatSendActions {
  /** Without a message, sends the composer draft. Pass the DOM event of a user submission. */
  submit(...args: Parameters<ChatPageHost["handleSendChat"]>): Promise<boolean | void>;
  /** Stops the run and pauses the queue. Clears the draft unless `preserveDraft` is set. */
  abort(...args: Parameters<ChatPageHost["handleAbortChat"]>): Promise<void>;
  readonly queue: {
    retry(id: string): void;
    steer(id: string): void;
    move(id: string, targetId: string): void;
    edit(id: string): void;
    update(draftText: string, mentions?: readonly HumanMention[]): void;
    submit(): void;
    cancelEdit(): void;
    remove(id: string): void;
    /** Like remove, with the failure text of the transcript's discard action. */
    discard(id: string): void;
    pause(): void;
    resume(): void;
    /** Removes the rows that a pause left waiting. */
    clear(): void;
    /** Copies the original text of a row that is marked `cancelled`. */
    copy(id: string): void;
  };
  dismissPendingInput(id: string): void;
  steerPendingInput(runId: string): void;
  /** Pages through input the Gateway saved. "earlier" does nothing on the last page. */
  showPendingInputs(page: "earlier" | "latest"): void;
}

export interface ChatSendEngine {
  readonly actions: ChatSendActions;
  readonly outbox: ChatOutboxView;
}

export interface ChatSendEngineInput {
  /** Must already hold the handlers from createChatSendHandlers. */
  state: ChatPageHost;
  /**
   * What the composer allows: write scope, sharing, archive, provider review and placement. The
   * send pipeline does not check these itself. `submit` does nothing while this is false.
   */
  canSend: () => boolean;
  /** The session is shared with this user as read-only. */
  participationBlocked: () => boolean;
  /** False for catalog sessions and for viewers who can only suggest. */
  nativeConversation: () => boolean;
  /** Called for each queued message the user discarded in any pane of this browser. */
  onDiscarded?: (item: ChatQueueItem) => void;
}

/**
 * Joins one pane to its Gateway's outbox and exposes the send actions. Create it once per page
 * state, in an injection context: a second subscription for the same state replaces the first.
 */
export function createChatSendEngine(input: ChatSendEngineInput): ChatSendEngine {
  const { state } = input;
  const gateway = inject(GatewayService);
  const destroyRef = inject(DestroyRef);
  const run = chatRunPresentation(state);
  const revision = () => undefined;

  const queueChanged = storeSignal(
    { subscribe: (notify) => subscribeChatOutboxQueue(state, notify) },
    revision,
  );
  const editChanged = storeSignal(
    { subscribe: (notify) => subscribeQueuedMessageEdit(state, notify) },
    revision,
  );
  const runChanged = storeSignal({ subscribe: (notify) => run.subscribeNonText(notify) }, revision);

  const leaveOutbox = untracked(() => chatOutboxOwner(state).subscribe(state, input.onDiscarded));
  destroyRef.onDestroy(() => {
    chatOutboxOwner(state).admissions.cancelRequests(state);
    leaveOutbox();
  });

  const readCapabilities = (snapshot: ApplicationGatewaySnapshot): ChatOutboxCapabilities => {
    const session = selectedChatSessionRow(state);
    const connected = snapshot.phase === "connected";
    const participates = !input.participationBlocked();
    const reviewing = Boolean(session?.providerReview);
    const usesPendingInputs =
      participates && input.nativeConversation() && session?.sharingRole !== "viewer";
    const canSteerNow =
      usesPendingInputs &&
      !invitedSessionAccess(session) &&
      readSessionMethodAccess(snapshot, {
        method: "chat.steerNow",
        requiredScope: "operator.write",
        sessionScope: true,
        session,
      }).allowed;
    return {
      retry: !reviewing,
      resume: !reviewing,
      steer: canSteerNow && !reviewing && hasDirectSessionRun(state),
      move: participates,
      edit: participates,
      dismissPendingInput:
        connected &&
        usesPendingInputs &&
        readSessionMethodAccess(snapshot, {
          method: "chat.pendingInputs.dismiss",
          requiredScope: "operator.sessions.write",
          session,
        }).allowed,
      steerNow: connected && canSteerNow,
    };
  };
  const can = computed(() => {
    runChanged();
    queueChanged();
    return readCapabilities(gateway.snapshot());
  });
  // Read again at the time of the action: a view can hold an outdated callback.
  const allows = (action: keyof ChatOutboxCapabilities) =>
    untracked(() => readCapabilities(gateway.store.snapshot))[action];

  return {
    outbox: {
      queue: computed(() => {
        queueChanged();
        return state.chatQueue;
      }),
      parked: computed(() => {
        queueChanged();
        return new Set(parkedChatQueueRows(state));
      }),
      queuedEdit: computed(
        () => {
          editChanged();
          queueChanged();
          return activeQueuedMessageEdit(state);
        },
        // The draft of an edit changes inside the same object.
        { equal: (previous, next) => previous === null && next === null },
      ),
      pendingInputs: computed(
        () => {
          runChanged();
          return getChatPendingInputs(state);
        },
        { equal: (previous, next) => previous === undefined && next === undefined },
      ),
      display: computed(() => {
        runChanged();
        queueChanged();
        editChanged();
        return chatInputDisplay(state);
      }),
      can,
    },
    actions: {
      submit: async (...args) => {
        if (untracked(input.canSend)) {
          return state.handleSendChat(...args);
        }
      },
      abort: (...args) => state.handleAbortChat(...args),
      queue: {
        retry: (id) => {
          if (allows("retry")) {
            void state.retryQueuedChatMessage(id);
          }
        },
        steer: (id) => {
          if (allows("steer")) {
            void state.steerQueuedChatMessage(id);
          }
        },
        move: (id, targetId) => {
          if (allows("move")) {
            state.moveQueuedChatMessage(id, targetId);
          }
        },
        edit: (id) => {
          if (allows("edit")) {
            state.editQueuedChatMessage(id);
          }
        },
        update: (draftText, mentions) => {
          if (allows("edit")) {
            state.updateQueuedChatMessageEdit(draftText, mentions);
          }
        },
        submit: () => {
          if (allows("edit")) {
            state.submitQueuedChatMessageEdit();
          }
        },
        cancelEdit: () => state.cancelQueuedChatMessageEdit(),
        remove: (id) => state.removeQueuedMessage(id),
        discard: (id) => state.removeQueuedMessage(id, "discard"),
        pause: () => setChatQueuePaused(state, true),
        resume: () => {
          if (allows("resume")) {
            resumeChatQueue(state);
          }
        },
        clear: () => clearChatQueue(state),
        copy: (id) => {
          const inputId = pendingInputId(id);
          if (inputId !== undefined) {
            void mutateChatPendingInput(state, { kind: "copy", inputId });
          }
        },
      },
      dismissPendingInput: (inputId) => {
        if (allows("dismissPendingInput")) {
          void mutateChatPendingInput(state, { kind: "dismiss", inputId });
        }
      },
      steerPendingInput: (runId) => {
        if (allows("steerNow")) {
          void mutateChatPendingInput(state, { kind: "steer", runId });
        }
      },
      showPendingInputs: (page) => {
        const before = untracked(() => getChatPendingInputs(state))?.page.nextBefore;
        if (page === "latest") {
          void loadChatPendingInputs(state);
        } else if (before !== undefined) {
          void loadChatPendingInputs(state, before);
        }
      },
    },
  };
}
