import { computed, effect, untracked, type Signal } from "@angular/core";
import {
  readRunFailureNotice,
  type RunFailureNotice,
} from "@openclaw-src/shared/run-failure-notice.js";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import type { ChatQueueDisplayItem, ChatQueueItem } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isSessionRunVisuallyActive } from "@ui/lib/session-run-state.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { projectChatFailureRetirements } from "@ui/pages/chat/chat-failure-retirement.ts";
import type { ChatPendingInputView } from "@ui/pages/chat/chat-pending-inputs.types.ts";
import {
  buildPendingInputQueueItems,
  getChatPendingInputs,
  isPendingInputDismissHidden,
  mutateChatPendingInput,
} from "@ui/pages/chat/chat-pending-inputs.ts";
import { chatStartupStatusLabel } from "@ui/pages/chat/chat-run-startup.ts";
import { isChatRunWorking } from "@ui/pages/chat/chat-run-working.ts";
import type { AsyncQuestionPresentation } from "@ui/pages/chat/components/chat-async-question.types.ts";
import { createChatAttachmentDropHandlers } from "@ui/pages/chat/components/chat-attachments.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { selectChatInputDisplay } from "@ui/pages/chat/history-merge.ts";
import { chatFailureRunId } from "@ui/pages/chat/run-lifecycle.ts";
import { workspaceResultConflictFromTranscript } from "@ui/pages/chat/workspace-conflict.ts";
import type { TranscriptProps } from "../../../chat/transcript/engine";
import { layerProps } from "../../../chat/transcript/view/layer-props";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import type { PaneChatProps } from "../pane";
import { readChatHistoryView } from "../run-engine";
import { createSelectionComments } from "./selection-comments";

registerEnglishCatalog(registerChatComposerEnglish);

type PendingInput = ChatPendingInputView["page"]["items"][number];
type AttachmentDropHandlers = ReturnType<typeof createChatAttachmentDropHandlers>;

export type ChatViewFrameOptions = AdapterOptions & {
  /** What the pane shows: `chatProps` of a `ChatPane`. */
  props: () => PaneChatProps;
  /** The questions that an agent asked in its messages, for this conversation. */
  asyncQuestions: () => AsyncQuestionPresentation;
  /** `replacement`: prefer the composer of a plugin, when one replaced ours. */
  focusComposer: (replacement?: boolean) => void;
  /** Opens the explanation of a usage limit again, for the run that failed at it. */
  readUsageLimitDetails?: TranscriptProps["readUsageLimitDetails"];
};

export interface ChatViewFrame {
  readonly props: Signal<PaneChatProps>;
  /** For `createTranscriptView` and `createTranscriptSurface`. */
  readonly transcriptProps: Signal<TranscriptProps>;
  /** The saved messages that wait in the gateway. The object is changed in place. */
  readonly pendingInputs: Signal<ChatPendingInputView | undefined>;
  /** What waits to be sent, as the composer lists it. */
  readonly displayQueue: Signal<ChatQueueDisplayItem[]>;
  /** The failure that the transcript records for the run that failed last. */
  readonly failureReceipt: Signal<RunFailureNotice | undefined>;
  readonly approvalSourceSession: Signal<GatewaySessionRow | undefined>;
  /** Set while the history of this conversation could not be read. */
  readonly historyFailure: Signal<{ readonly message: string } | null>;
  /** Nothing to show in the transcript: no message, no run and nothing that waits. */
  readonly transcriptEmpty: Signal<boolean>;
  /** Opens an image that the user clicked. */
  readonly openImage: (item: ImageLightboxItem) => void;
  /** For the whole conversation. They keep count of the nested elements that a drag enters. */
  readonly attachmentDropHandlers: AttachmentDropHandlers;
  /** The message bubbles on screen. */
  readonly commentSourceBubbles: () => Iterable<HTMLElement> | undefined;
}

const placementQueues = new WeakMap<
  readonly ChatQueueItem[],
  { initialTurn: ChatQueueItem; queue: ChatQueueItem[] }
>();

/** The queue with the first message of a session that is still starting. */
function withInitialTurn(queue: ChatQueueItem[], initialTurn: ChatQueueItem | undefined) {
  if (!initialTurn) {
    return queue;
  }
  let cached = placementQueues.get(queue);
  if (cached?.initialTurn !== initialTurn) {
    cached = { initialTurn, queue: [...queue, initialTurn] };
    placementQueues.set(queue, cached);
  }
  return cached.queue;
}

const isRevoked = (input: PendingInput) =>
  input.state === "cancelled" && input.endCause === "revoked";

/**
 * Turns what a pane shows into what its transcript, its composer and its notices show. Port of
 * ui/src/pages/chat/chat-view-frame.ts. The functions keep their identity as long as they exist.
 */
export function createChatViewFrame(options: ChatViewFrameOptions): ChatViewFrame {
  const injector = adapterInjector(createChatViewFrame, options);
  const { asyncQuestions, focusComposer } = options;
  const props = computed(options.props);
  const read = () => untracked(props);

  const commentSourceBubbles = () =>
    read().transcript.controller.messageElements?.elements.values();
  const selection = createSelectionComments({
    read,
    bubbles: commentSourceBubbles,
    focusComposer: () => focusComposer(),
  });

  const pendingInputs = computed(
    () => {
      const { historyState } = props();
      return historyState && getChatPendingInputs(historyState);
    },
    { equal: (previous, next) => previous === undefined && next === undefined },
  );
  const displayedInputs = computed((): PendingInput[] | undefined => {
    const view = pendingInputs();
    return (
      view && [
        ...view.page.items.filter(
          (input) => !input.queued && !isPendingInputDismissHidden(view, input.id),
        ),
        ...view.queuedInputs,
      ]
    );
  });

  const placement = computed(() => props().placementStartup);
  const startingPlacement = computed(() => {
    const status = placement();
    return status?.phase === "failed" ? null : status;
  });
  const queue = computed(() => withInitialTurn(props().queue, placement()?.initialTurn));
  const runWorking = computed(() => Boolean(startingPlacement()) || isChatRunWorking(props()));
  const startupLabel = computed(() => {
    const { startupStatus, selectedSession, environmentStartStatus } = props();
    return startupStatus?.state === "status" &&
      startupStatus.phase === "preparing_workspace" &&
      selectedSession?.worktreeState?.startsWith("removed-")
      ? t("chat.composer.workspaceRestoring")
      : chatStartupStatusLabel(startupStatus, startingPlacement(), environmentStartStatus);
  });

  const allMessages = computed(() => props().messages);
  const activeConflict = computed(() => props().workspaceConflict?.stagedResultRef);
  const messages = computed(() => {
    // The notice above offers the recovery of this conflict; its row comes back with the dismissal.
    const active = activeConflict();
    return active
      ? allMessages().filter(
          (message) => workspaceResultConflictFromTranscript(message)?.stagedResultRef !== active,
        )
      : allMessages();
  });
  const failureActionsRunId = computed(() => {
    const { runActive, runError, selectedSession } = props();
    return runActive ? undefined : chatFailureRunId(runError, selectedSession);
  });
  const failedRunId = computed(() => {
    const { runError } = props();
    return runError ? runError.runId : failureActionsRunId();
  });
  const failureReceipt = computed(() => {
    const runId = failedRunId();
    if (runId) {
      for (const message of messages()) {
        const receipt = readRunFailureNotice(message, { audience: "desktop" });
        if (receipt?.runId === runId) {
          return receipt;
        }
      }
    }
    return undefined;
  });
  const retiredFailures = computed(() => projectChatFailureRetirements(props(), queue()));
  const failureRetirement: TranscriptProps["failureRetirement"] = (runId) =>
    retiredFailures()(runId);
  // It also records which failures stay retired when the transcript is read again.
  effect(() => void retiredFailures(), { injector });

  effect(
    () => {
      const { paneId, onAsyncQuestionSubmit } = props();
      const { discard } = asyncQuestions();
      const context = getTranscriptState(paneId).transcriptRenderContext;
      context.onAsyncQuestionSubmit = onAsyncQuestionSubmit;
      context.onAsyncQuestionDiscard = discard;
    },
    { injector },
  );

  const openTranscriptImage = (item: ImageLightboxItem, requestVersion?: number) =>
    requestVersion === undefined
      ? read().onOpenImage?.(item)
      : read().onOpenImage?.(item, requestVersion);
  const mutatePendingInput = (action: Parameters<typeof mutateChatPendingInput>[1]) => {
    const { historyState } = read();
    if (historyState) {
      void mutateChatPendingInput(historyState, action);
    }
  };
  const dismissPendingInput = (inputId: string) => mutatePendingInput({ kind: "dismiss", inputId });
  const steerNow = (runId: string) => mutatePendingInput({ kind: "steer", runId });
  const focusAnyComposer = () => focusComposer(true);

  const transcriptProps = computed((): TranscriptProps => {
    const chat = props();
    const { connected, historyState, startupStatus, placementStartup } = chat;
    const starting = startingPlacement();
    const initialTurn = placementStartup?.initialTurn;
    const canComment = chat.canSend && !chat.suggestionComposer;
    const phase = startupStatus?.phase;
    return layerProps(chat, {
      messages: messages(),
      asyncQuestions: asyncQuestions(),
      loading: chat.loading && !starting,
      streamStartedAt: starting?.startedAt ?? chat.streamStartedAt,
      queue: queue(),
      initialTurnId: initialTurn?.id,
      pendingInputs: displayedInputs(),
      canResend: canComment,
      runActive: chat.runActive === true,
      runWorking: runWorking(),
      runFinalizing: !isSessionRunVisuallyActive(true, phase),
      runFinishing: phase === "finishing",
      startupLabel: startupLabel(),
      fallbackModel: startupStatus?.fallbackModel,
      fallbackWaiting: phase === "waiting_for_model" || phase === "starting_model",
      retryAt: startupStatus?.phase === "retrying" ? startupStatus.retryAt : undefined,
      fallbackRunError: failureReceipt() ? undefined : (chat.runError ?? undefined),
      readUsageLimitDetails: options.readUsageLimitDetails,
      failureActionsRunId: failureActionsRunId(),
      failureRetirement,
      questionPrompts: chat.gatewayQuestionPrompts,
      agents: chat.agentsList?.agents,
      onOpenImage: openTranscriptImage,
      queuedMessageAction: initialTurn && {
        id: initialTurn.id,
        waitingForPlacement: placementStartup.phase !== "sending",
        onAction: connected ? chat.onRetrySessionPlacementStartup : undefined,
        onDiscard: chat.onDiscardSessionPlacementStartup,
      },
      onRetryQueuedMessage: connected && chat.canSend ? chat.onQueueRetry : undefined,
      onDiscardQueuedMessage: chat.onDiscardQueuedMessage ?? chat.onQueueRemove,
      onDismissPendingInput:
        connected && chat.canDismissPendingInputs && historyState ? dismissPendingInput : undefined,
      onSteerNow: connected && chat.canSteerNow && historyState ? steerNow : undefined,
      resolveHomeAgentSelection: canComment ? selection.resolveHomeAgent : undefined,
      onCompanionSelection: canComment ? selection.askSideChat : undefined,
      onNewSessionSelection: selection.askNewSession,
      commentAttachments: chat.suggestionComposer ? undefined : chat.attachments,
      commentsDisabled: !chat.canSend || Boolean(chat.readSignal?.aborted),
      onAddToChat: canComment ? selection.addToChat : undefined,
      onFocusComposer: focusAnyComposer,
    } satisfies Partial<TranscriptProps>);
  });

  const inputDisplay = computed(() => {
    const { messages: stored, queue: waiting } = props();
    return selectChatInputDisplay(stored, waiting, displayedInputs() ?? []);
  });

  const dropTarget = {
    get canCompose() {
      return read().canSend;
    },
    get suggestionComposer() {
      return read().suggestionComposer;
    },
    get uploadConfig() {
      return read().uploadConfig;
    },
  };
  let drag = createChatAttachmentDropHandlers(dropTarget);

  return {
    props,
    transcriptProps,
    pendingInputs,
    displayQueue: computed(() => {
      const { queuedInputs, queue: waiting } = inputDisplay();
      return [
        ...buildPendingInputQueueItems(
          [...queuedInputs, ...(displayedInputs()?.filter(isRevoked) ?? [])],
          pendingInputs()?.cancelling,
        ),
        ...waiting,
      ];
    }),
    failureReceipt,
    approvalSourceSession: computed(() => {
      const { inlineApproval, sessions } = props();
      const key = inlineApproval?.sourceSessionKey;
      return key
        ? sessions?.sessions.find((row) => areUiSessionKeysEquivalent(row.key, key))
        : undefined;
    }),
    historyFailure: computed(
      () => {
        const { historyState } = props();
        const load = historyState && readChatHistoryView(historyState);
        return load?.phase === "failed" ? { message: load.message ?? "" } : null;
      },
      { equal: (previous, next) => previous?.message === next?.message },
    ),
    transcriptEmpty: computed(() => {
      const chat = props();
      const inputs = inputDisplay();
      return (
        !runWorking() &&
        !chat.runError &&
        chat.messages.length === 0 &&
        inputs.pendingInputs.length === 0 &&
        inputs.queuedInputs.length === 0 &&
        chat.toolMessages.length === 0 &&
        chat.streamSegments.length === 0 &&
        !chat.stream &&
        queue().length === 0
      );
    }),
    openImage: (item) => openTranscriptImage(item, read().onRequestOpenImage?.()),
    attachmentDropHandlers: {
      onDragenter: (event) => drag.onDragenter(event),
      onDragleave: (event) => drag.onDragleave(event),
      onDragover: (event) => drag.onDragover(event),
      onDrop: (event) => {
        // The files belong to what is on screen now, also when that changes while they are read.
        const chat = read();
        createChatAttachmentDropHandlers(layerProps(chat, { canCompose: chat.canSend })).onDrop(
          event,
        );
        drag = createChatAttachmentDropHandlers(dropTarget);
      },
    },
    commentSourceBubbles,
  };
}
