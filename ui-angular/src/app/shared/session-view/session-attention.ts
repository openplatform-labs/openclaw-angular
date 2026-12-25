import {
  DestroyRef,
  runInInjectionContext,
  signal,
  type Injector,
  type Signal,
} from "@angular/core";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import type { SessionAgentStatus } from "@openclaw/gateway-protocol/session-agent-status";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { compactApprovalCommand } from "@ui/app/approval-presentation.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { canUseQuestionPrompts } from "@ui/app/question-prompt-client.ts";
import {
  disposeQuestionPromptState,
  handleQuestionPromptEvent,
  listQuestionPrompts,
  refreshPendingQuestionsWithRetry,
  setQuestionPromptClient,
  type QuestionPromptState,
} from "@ui/app/question-prompt.ts";
import {
  summarizeSidebarSessionAttention,
  type SidebarSessionAttention,
} from "@ui/components/app-sidebar-session-types.ts";
import { SidebarProjectionMemo } from "@ui/components/sidebar-projection-cache.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { createSessionSnoozeWake } from "@ui/lib/reactive/session-snooze-wake.ts";
import { activeSessionAgentStatus, sessionRowAttention } from "@ui/lib/session-attention.ts";
import { uiConversationMatches } from "@ui/lib/sessions/session-key.ts";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";
import { parkedSignal } from "../../core/adapters/owner-signal";
import { storeSignal } from "../../core/state/store-signal";

export type SessionAttentionResolver = (
  row: Partial<GatewaySessionRow> & { key: string },
) => SidebarSessionAttention;

export type SessionAttention = {
  /** Tracks questions, approvals and deadlines. Holds the last resolver while not presented. */
  readonly resolve: Signal<SessionAttentionResolver>;
  readResolver(): SessionAttentionResolver;
  /** The status an agent set, while it is valid. Its end refreshes the resolver. */
  resolveSessionAgentStatus(
    row: Pick<GatewaySessionRow, "agentStatus">,
  ): SessionAgentStatus | undefined;
  scheduleSessionSnoozeWake(rows: Iterable<Pick<GatewaySessionRow, "snoozedUntil">>): void;
  /** Loads and follows questions until the returned function runs. Connecting again is allowed. */
  connect(): () => void;
};

export type SessionAttentionOptions = AdapterOptions & {
  context: ApplicationContext;
  questions: QuestionPromptState;
  host: { readonly isConnected: boolean };
  presented: () => boolean;
  onSnoozeWake?: () => void;
};

/** What each session needs from the user. Replaces ui/src/components/session-attention.ts. */
export function createSessionAttention(options: SessionAttentionOptions): SessionAttention {
  const { context, questions, host, presented } = options;
  const injector = adapterInjector(createSessionAttention, options);
  const destroyRef = injector.get(DestroyRef);
  const store = { equal: Object.is, destroyRef };
  const hello = storeSignal(context.gateway, () => context.gateway.snapshot.hello, store);
  const agentsList = storeSignal(context.agents, () => context.agents.state.agentsList, store);
  const prompts = storeSignal(questions, () => questions.revision, store);
  const approvals = storeSignal(
    context.overlays,
    () => context.overlays.snapshot.approvalQueue,
    store,
  );
  const deadlines = signal(0);
  let memo = new SidebarProjectionMemo<SessionAttentionResolver>();
  let expiryTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
  let expiryAt = Infinity;
  let disconnect: (() => void) | undefined;

  const deadlinePassed = () => {
    if (host.isConnected) {
      memo = new SidebarProjectionMemo<SessionAttentionResolver>();
      deadlines.update((value) => value + 1);
    }
  };
  const wake = runInInjectionContext(injector, () =>
    createSessionSnoozeWake(() => {
      options.onSnoozeWake?.();
      deadlinePassed();
    }),
  );
  const clearExpiry = () => {
    globalThis.clearTimeout(expiryTimer);
    expiryTimer = undefined;
    expiryAt = Infinity;
  };

  const resolveSessionAgentStatus: SessionAttention["resolveSessionAgentStatus"] = (row) => {
    const status = activeSessionAgentStatus(row);
    if (status && host.isConnected && status.expiresAt < expiryAt) {
      globalThis.clearTimeout(expiryTimer);
      expiryAt = status.expiresAt;
      expiryTimer = globalThis.setTimeout(
        () => {
          expiryAt = Infinity;
          deadlinePassed();
        },
        Math.max(0, status.expiresAt - Date.now() + 1),
      );
    }
    return status;
  };

  const createResolver = (): SessionAttentionResolver => {
    const identity = {
      hello: context.gateway.snapshot.hello,
      agentsList: context.agents.state.agentsList,
    };
    const requests = [...pendingQuestions(questions), ...pendingApprovals(context)];
    return (row) => {
      const requested = summarizeSidebarSessionAttention(
        requests
          .filter((request) =>
            uiConversationMatches(
              identity,
              row.key,
              request.sessionKey,
              request.agentId,
              row.agentId,
            ),
          )
          .map((request) => ({ kind: request.kind, requests: [request] })),
      );
      if (requested.kind !== "none") {
        return requested;
      }
      resolveSessionAgentStatus(row);
      return sessionRowAttention(row);
    };
  };
  const readResolver = () =>
    memo.read(
      () => [
        questions.revision,
        context.overlays.snapshot.approvalQueue,
        context.gateway.snapshot.hello,
        context.agents.state.agentsList,
      ],
      createResolver,
    );

  const connect = () => {
    disconnect?.();
    const stopQuestions = followQuestions(context, questions, host);
    const stop = () => {
      if (disconnect === stop) {
        disconnect = undefined;
        stopQuestions();
        clearExpiry();
        wake([]);
      }
    };
    return (disconnect = stop);
  };
  destroyRef.onDestroy(() => disconnect?.());

  return {
    resolve: parkedSignal(() => {
      deadlines();
      hello();
      agentsList();
      prompts();
      approvals();
      return readResolver();
    }, presented),
    readResolver,
    resolveSessionAgentStatus,
    scheduleSessionSnoozeWake: (rows) => wake(host.isConnected ? rows : []),
    connect,
  };
}

/** Binds the question state to the connected client, and to nothing without the access. */
function followQuestions(
  { gateway }: ApplicationContext,
  questions: QuestionPromptState,
  host: { readonly isConnected: boolean },
): () => void {
  let client: ApplicationContext["gateway"]["snapshot"]["client"] | undefined;
  const synchronize = () => {
    const { snapshot } = gateway;
    const next =
      snapshot.phase === "connected" &&
      canUseQuestionPrompts(snapshot) &&
      isGatewayMethodAdvertised({ hello: snapshot.hello }, "question.list") === true
        ? snapshot.client
        : null;
    if (client === next) {
      return;
    }
    if (client !== undefined) {
      disposeQuestionPromptState(questions);
    }
    client = next;
    setQuestionPromptClient(questions, next);
    if (next) {
      refreshPendingQuestionsWithRetry(
        questions,
        next,
        () =>
          host.isConnected &&
          gateway.snapshot.phase === "connected" &&
          gateway.snapshot.client === next,
      );
    }
  };
  const stops = [
    gateway.subscribe(synchronize),
    gateway.subscribeEvents((event) => {
      if (host.isConnected) {
        handleQuestionPromptEvent(questions, event);
      }
    }),
  ];
  synchronize();
  return () => {
    stops.forEach((stop) => stop());
    disposeQuestionPromptState(questions);
  };
}

function pendingQuestions(questions: QuestionPromptState) {
  return listQuestionPrompts(questions)
    .filter((prompt) => prompt.status === "pending")
    .map((prompt) => ({
      sessionKey: prompt.sessionKey,
      agentId: prompt.agentId,
      kind: "question" as const,
      id: prompt.id,
      preview: attentionPreview(prompt.questions[0]?.question ?? ""),
      count: prompt.questions.length,
      createdAtMs: prompt.createdAtMs,
    }));
}

function pendingApprovals({ overlays }: ApplicationContext) {
  return overlays.snapshot.approvalQueue.map((approval) => ({
    sessionKey: approval.request.sessionKey,
    agentId: approval.request.agentId,
    kind: "approval" as const,
    id: approval.id,
    preview:
      approval.kind === "exec"
        ? compactApprovalCommand(approval.request.command)
        : attentionPreview(approval.pluginTitle ?? approval.request.command),
    count: 1,
    createdAtMs: approval.createdAtMs,
  }));
}

function attentionPreview(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 240 ? `${truncateUtf16Safe(line, 239)}…` : line;
}
