import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { scopedAgentParamsForSession } from "@ui/lib/sessions/navigation.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";

/** The run, session and account a Stop control was shown for. */
export type ChatStopTarget = {
  readonly sessionKey: string;
  readonly runId: string | null;
  readonly client: ChatPageHost["client"];
  readonly recoveryScope: string | undefined;
  readonly agentId: string | undefined;
  readonly sessionId: string | undefined;
  /** The runs of the session, when the pane has no run of its own. */
  readonly activeRunIds: readonly string[] | undefined;
};

export function captureStopTarget(
  host: ChatPageHost,
  snapshot: ApplicationGatewaySnapshot,
): ChatStopTarget {
  const { client, sessionKey } = host;
  const session = selectedChatSessionRow(host);
  const runId = host.chatRunId ?? null;
  return {
    sessionKey,
    runId,
    client,
    recoveryScope: snapshot.hello?.auth?.recoveryScope ?? client?.recoveryScope,
    agentId: scopedAgentParamsForSession(host, sessionKey).agentId,
    sessionId: session?.sessionId,
    activeRunIds: runId ? undefined : session?.activeRunIds?.slice(),
  };
}

/**
 * Whether the pane still shows what the reader wanted to stop. Facts that were unknown when the
 * control was shown, or are unknown now, do not count as a change.
 */
export function ownsStopTarget(
  host: ChatPageHost,
  snapshot: ApplicationGatewaySnapshot,
  target: ChatStopTarget,
): boolean {
  const { client, sessionKey } = target;
  const recoveryScope =
    snapshot.hello?.auth?.recoveryScope ??
    // A connected client reports the previous account until its own is ready.
    (snapshot.phase !== "connected" || client?.recoveryScopeReady
      ? client?.recoveryScope
      : undefined);
  const session = selectedChatSessionRow(host);
  return (
    host.client === client &&
    snapshot.client === client &&
    recoveryScope === target.recoveryScope &&
    host.sessionKey === sessionKey &&
    scopedAgentParamsForSession(host, sessionKey).agentId === target.agentId &&
    (host.chatRunId ?? null) === target.runId &&
    (!target.sessionId || !session?.sessionId || session.sessionId === target.sessionId) &&
    (!target.activeRunIds || sameRuns(target.activeRunIds, session?.activeRunIds))
  );
}

/** Stricter than ownsStopTarget(): a control must take up facts that became known. */
export function sameStopTarget(left: ChatStopTarget, right: ChatStopTarget): boolean {
  return (
    left.sessionKey === right.sessionKey &&
    left.runId === right.runId &&
    left.client === right.client &&
    left.recoveryScope === right.recoveryScope &&
    left.agentId === right.agentId &&
    left.sessionId === right.sessionId &&
    (left.activeRunIds
      ? sameRuns(left.activeRunIds, right.activeRunIds)
      : right.activeRunIds === undefined)
  );
}

function sameRuns(left: readonly string[], right: readonly string[] | undefined): boolean {
  return left.length === right?.length && left.every((runId) => right.includes(runId));
}
