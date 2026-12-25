import { computed, type Signal } from "@angular/core";
import type { ProgressCard, SessionRunStatus } from "@openclaw/gateway-protocol";
import type { SessionProgressCardRefreshAction } from "@ui/components/session-progress-card.ts";
import type { SessionProgressCardRuntime } from "@ui/lib/session-progress-runtime.ts";
import { projectProgressCardRuntime } from "@ui/pages/chat/chat-progress-card-runtime.ts";
import { isChatRunWorking } from "@ui/pages/chat/chat-run-working.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";

export type ProgressCardProps = Pick<
  ChatComposerProps,
  | "canSend"
  | "collapseTaskProgress"
  | "connected"
  | "gatewayScope"
  | "getTranscriptElement"
  | "onClearSavedProgressCard"
  | "onDismissProgressCard"
  | "onProgressManipulate"
  | "progressCard"
  | "progressCardIdentity"
  | "progressCardInitialLoading"
  | "progressCardLifetime"
  | "progressCardRefresh"
  | "queue"
  | "readingHistory"
  | "runActive"
  | "runStatus"
  | "selectedSession"
  | "sessionKey"
  | "startupStatus"
  | "subagentParentKey"
  | "subagentSessions"
  | "subagentSessionsHydrated"
  | "subagentSessionsPending"
  | "subagentSessionsUnavailable"
>;

/** What the shared card for the progress of a session needs above the composer. */
export interface ComposerProgressCard {
  readonly card: ProgressCard;
  readonly sessionStatus: SessionRunStatus | undefined;
  readonly startedAt: number | undefined;
  readonly endedAt: number | undefined;
  readonly hasActiveRun: boolean;
  /** How the run and its helpers stand. */
  readonly runtime: SessionProgressCardRuntime;
  readonly startsCollapsed: boolean;
  /** Undefined without a connection or the right to send. */
  readonly refresh: SessionProgressCardRefreshAction | undefined;
  readonly onDismiss: ((card: ProgressCard) => void) | undefined;
  readonly onClearSaved: ((card: ProgressCard) => void) | undefined;
  /** Decides when the card opens and closes by itself. */
  readonly disclosure: {
    readonly gatewayScope: object | undefined;
    readonly sessionIdentity: string | undefined;
    readonly cardLifetime: object | undefined;
    readonly readingHistory: boolean | undefined;
    readonly getTranscriptElement: (() => HTMLElement | null) | undefined;
    readonly onManipulate: (() => void) | undefined;
  };
}

/** An open question of this session takes the place of the progress. */
export function showsComposerProgress(question: QuestionPanelProps | null): boolean {
  return (
    !question ||
    question.model.nonBlocking === true ||
    question.model.requestedBySession !== undefined ||
    question.model.collapsed
  );
}

/**
 * The progress of the work above the composer. "loading" keeps its place, and null hides it.
 * `PaneProgress` owns the card. Port of
 * ui/src/pages/chat/components/chat-composer-progress-card.tsx.
 */
export function createComposerProgressCard(
  props: Signal<ProgressCardProps>,
): Signal<ComposerProgressCard | "loading" | null> {
  return computed(() => {
    const chat = props();
    const card = chat.progressCard;
    if (!card) {
      return chat.progressCardInitialLoading ? "loading" : null;
    }
    const session = chat.selectedSession;
    return {
      card,
      sessionStatus: session?.status,
      startedAt: session?.startedAt,
      endedAt: session?.endedAt,
      hasActiveRun: isChatRunWorking(chat),
      runtime: projectProgressCardRuntime(session, chat, card.updatedAt, chat.connected),
      startsCollapsed: Boolean(chat.collapseTaskProgress),
      refresh: chat.connected && chat.canSend ? chat.progressCardRefresh : undefined,
      onDismiss: chat.onDismissProgressCard,
      onClearSaved: chat.onClearSavedProgressCard,
      disclosure: {
        gatewayScope: chat.gatewayScope,
        sessionIdentity: chat.progressCardIdentity,
        cardLifetime: chat.progressCardLifetime,
        readingHistory: chat.readingHistory,
        getTranscriptElement: chat.getTranscriptElement,
        onManipulate: chat.onProgressManipulate,
      },
    };
  });
}
