import { computed, DestroyRef, inject, untracked, type Signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ExecApprovalDecision } from "@ui/app/exec-approval.ts";
import { SHELL_APPROVALS_OPEN_EVENT } from "@ui/app/lazy-shell-action.ts";
import { canUseQuestionPrompts } from "@ui/app/question-prompt-client.ts";
import {
  createQuestionPromptState,
  disposeQuestionPromptState,
  handleQuestionPromptEvent,
  listQuestionPrompts,
  refreshPendingQuestionsWithRetry,
  setQuestionPromptClient,
  type QuestionPromptState,
} from "@ui/app/question-prompt.ts";
import { uiConversationMatches } from "@ui/lib/sessions/session-key.ts";
import {
  EMPTY_QUESTION_PROJECTION,
  projectChildSessionQuestions,
  reuseQuestionProjection,
} from "@ui/pages/chat/chat-child-questions.ts";
import { chatHistoryRequests } from "@ui/pages/chat/chat-history-state.ts";
import {
  currentInlineSessionApproval,
  currentParticipantSessionApproval,
} from "@ui/pages/chat/session-approval-projection.ts";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { GatewayEvent } from "../../../core/gateway/gateway.service";
import { storeSignal } from "../../../core/state/store-signal";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

type Questions = typeof EMPTY_QUESTION_PROJECTION;
type OverlaySnapshot = ApplicationContext["overlays"]["snapshot"];

/** What the conversation waits for: questions and approvals. */
export type PaneAttentionView = {
  readonly gatewayQuestionPrompts: Questions["prompts"];
  /** For a question of a child session: where it comes from. */
  readonly gatewayQuestionSources: Questions["sources"];
  readonly inlineApproval: ReturnType<typeof currentInlineSessionApproval>;
  readonly participantApproval: ReturnType<typeof currentParticipantSessionApproval>;
  readonly approvalBusy: OverlaySnapshot["approvalBusy"] | undefined;
  readonly approvalCanGrant: boolean;
  readonly approvalErrors: OverlaySnapshot["approvalErrors"] | undefined;
  readonly approvalNodeNames: OverlaySnapshot["approvalNodeNames"] | undefined;
  /** Without the one that is shown inline. */
  readonly approvalPendingCount: number;
  readonly onOpenPendingApprovals: ((opener: HTMLButtonElement) => void) | undefined;
  readonly onApprovalDecision:
    ((approvalId: string, decision: ExecApprovalDecision) => unknown) | undefined;
};

export interface PaneAttention {
  readonly questions: QuestionPromptState;
  readonly view: Signal<PaneAttentionView>;
  connected(client: GatewayBrowserClient, isCurrent: () => boolean): void;
  disconnected(): void;
  handleEvent(event: GatewayEvent): void;
}

/** Port of projectConversationAttention in ui/src/pages/chat/chat-pane-context.ts. */
export function createPaneAttention(options: {
  context: ApplicationContext;
  state: PaneState;
  facts: PaneSessionFacts;
  panels: Pick<PanePanels, "childRoster">;
}): PaneAttention {
  const { context, facts, panels } = options;
  const { host, run } = options.state;
  const { overlays } = context;
  const questions = createQuestionPromptState();
  const prompts = storeSignal(questions, () => listQuestionPrompts(questions));
  const approvals = storeSignal(
    { subscribe: (notify) => overlays?.subscribe(notify) ?? (() => undefined) },
    () => overlays?.snapshot,
  );
  inject(DestroyRef).onDestroy(() => disposeQuestionPromptState(questions));

  const visible = computed(() => !facts.catalog() && !run.participationBlocked());
  const matches = (request: { sessionKey?: string | null; agentId?: string | null }) =>
    uiConversationMatches(
      host,
      host.sessionKey,
      request.sessionKey,
      request.agentId,
      facts.agentId(),
    );
  let previousQuestions = EMPTY_QUESTION_PROJECTION;
  const questionView = computed(() => {
    const listed = visible() ? prompts() : [];
    const roster = panels.childRoster();
    // Keeps the objects of questions that did not change, so that a half given answer survives.
    previousQuestions = reuseQuestionProjection(
      previousQuestions,
      listed.filter(matches),
      visible()
        ? projectChildSessionQuestions(
            host,
            roster.subagentParentKey,
            roster.subagentSessions,
            listed,
          )
        : undefined,
    );
    return previousQuestions;
  });

  const openPendingApprovals = (opener: HTMLButtonElement) => {
    if (overlays.snapshot.approvalQueue.length > 0) {
      window.dispatchEvent(new CustomEvent(SHELL_APPROVALS_OPEN_EVENT, { detail: opener }));
    }
  };
  const inlineApproval = computed(() => {
    run.load();
    // The replay belongs to the history request, which the run engine tracks as a whole.
    void chatHistoryRequests(host).pendingApprovalReplay;
    return visible()
      ? currentInlineSessionApproval(host, facts.agentId(), approvals()?.approvalQueue, matches)
      : null;
  });
  const decide = (approvalId: string, decision: ExecApprovalDecision) =>
    overlays.decideApproval(decision, approvalId, untracked(inlineApproval) ?? undefined);

  return {
    questions,
    view: computed(() => {
      const snapshot = approvals();
      const { prompts: gatewayQuestionPrompts, sources: gatewayQuestionSources } = questionView();
      const inline = inlineApproval();
      facts.row();
      return {
        gatewayQuestionPrompts,
        gatewayQuestionSources,
        inlineApproval: inline,
        participantApproval: visible()
          ? currentParticipantSessionApproval(host, facts.agentId(), facts.gateway().selfUser?.id)
          : null,
        approvalBusy: snapshot?.approvalBusy,
        approvalCanGrant: snapshot?.approvalCanGrant ?? false,
        approvalErrors: snapshot?.approvalErrors,
        approvalNodeNames: snapshot?.approvalNodeNames,
        approvalPendingCount:
          snapshot?.approvalQueue.filter((entry) => entry.id !== inline?.id).length ?? 0,
        onOpenPendingApprovals: overlays && visible() ? openPendingApprovals : undefined,
        onApprovalDecision: overlays && visible() ? decide : undefined,
      };
    }),
    connected(client, isCurrent) {
      const allowed = canUseQuestionPrompts(context.gateway.snapshot);
      setQuestionPromptClient(questions, allowed ? client : null);
      if (allowed) {
        void refreshPendingQuestionsWithRetry(questions, client, isCurrent);
      }
    },
    disconnected: () => setQuestionPromptClient(questions, null),
    handleEvent: (event) => void handleQuestionPromptEvent(questions, event),
  };
}
