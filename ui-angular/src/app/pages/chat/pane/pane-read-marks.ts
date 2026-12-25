import { untracked } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { collectUnreadHiddenRunRows } from "@ui/components/app-sidebar-session-parent.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import { SessionUnreadPatchGuard } from "@ui/lib/sessions/unread.ts";
import { resolveChatAgentId, selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { restoresReply } from "./pane-hydration";
import type { PaneState } from "./pane-state";

/** Tells the gateway that the reader saw the session, and the runs that only it shows. */
export interface PaneReadMarks {
  mark(row: GatewaySessionRow | undefined): void;
  /** The pane was shown again: an unread mark that the reader set since then is respected. */
  beginActivation(): void;
  /** For another connection, which knows nothing of the earlier requests. */
  reset(): void;
}

/** Port of the read acknowledgement in ui/src/pages/chat/chat-pane-session.ts. */
export function createPaneReadMarks(options: {
  context: ApplicationContext;
  state: PaneState;
  readsReady: () => boolean;
}): PaneReadMarks {
  const { context, readsReady } = options;
  const { host, run, alive } = options.state;
  const guard = new SessionUnreadPatchGuard();
  const hiddenRuns = new Map<string, { revision: number | null; guard: SessionUnreadPatchGuard }>();
  const markAgain = (sessionKey: string) => {
    if (alive() && host.sessionKey === sessionKey) {
      mark(selectedChatSessionRow(host));
    }
  };

  const mark = (row: GatewaySessionRow | undefined): void => {
    if (!alive() || !row || !readsReady() || restoresReply(host.client)) {
      return;
    }
    const failureAt = row.endedAt ?? row.updatedAt ?? 0;
    const unreadFailure =
      (row.status === "failed" || row.status === "timeout") &&
      (row.lastReadAt == null || failureAt > row.lastReadAt);
    const unread =
      row.unread === true ||
      unreadFailure ||
      Boolean(row.agentStatus && row.agentStatus.expiresAt > Date.now());
    if (!unread) {
      guard.shouldPatch(host.sessionKey, false, row.markedUnreadAt);
    }
    const agentId = parseAgentSessionKey(row.key)?.agentId ?? resolveChatAgentId(host);
    const access = readSessionMethodAccess(context.gateway.snapshot, {
      method: "sessions.patch",
      params: { key: row.key, unread: false, agentId },
      sessionScope: true,
      session: row,
    });
    if (!access.allowed || row.sharingRole === "viewer" || run.participationBlocked()) {
      return;
    }
    markHiddenRuns(row);
    if (!unread || !guard.shouldPatch(host.sessionKey, true, row.markedUnreadAt)) {
      return;
    }
    const { sessionKey } = host;
    const settle = guard.settlePatch();
    void context.sessions
      .patch(
        row.key,
        { unread: false },
        { agentId, expectedMarkedUnreadAt: row.markedUnreadAt ?? null },
      )
      .then(
        (result) => {
          if (settle(result !== null) && result !== null) {
            untracked(() => markAgain(sessionKey));
          }
        },
        (error: unknown) => settle(false, error),
      );
  };

  const markHiddenRuns = (parent: GatewaySessionRow) => {
    const pending: GatewaySessionRow[] = [];
    const settlements = new Map<string, ReturnType<SessionUnreadPatchGuard["settlePatch"]>>();
    for (const row of collectUnreadHiddenRunRows(host.sessionsResult?.sessions ?? [], parent.key)) {
      if (row.markedUnreadAt != null || row.sharingRole === "viewer") {
        continue;
      }
      const agentId = parseAgentSessionKey(row.key)?.agentId ?? resolveChatAgentId(host);
      const access = readSessionMethodAccess(context.gateway.snapshot, {
        method: "sessions.patchMany",
        params: { targets: [{ key: row.key, agentId }], patch: { unread: false } },
        sessionScope: true,
        session: row,
      });
      if (!access.allowed) {
        continue;
      }
      const revision = row.updatedAt ?? null;
      let request = hiddenRuns.get(row.key);
      if (!request || request.revision !== revision) {
        request = { revision, guard: new SessionUnreadPatchGuard() };
        hiddenRuns.set(row.key, request);
      }
      if (request.guard.shouldPatch(row.key, true)) {
        pending.push(row);
        settlements.set(row.key, request.guard.settlePatch());
      }
    }
    if (pending.length === 0) {
      return;
    }
    const { sessionKey } = host;
    void context.sessions
      .acknowledgeHiddenRuns(pending, { agentId: resolveChatAgentId(host) })
      .then(
        (outcomes) => {
          let acknowledged = false;
          for (const { key, ok, error } of outcomes) {
            acknowledged = (settlements.get(key)?.(ok, error) && ok) || acknowledged;
          }
          if (acknowledged) {
            untracked(() => markAgain(sessionKey));
          }
        },
        (error: unknown) => {
          for (const settle of settlements.values()) {
            settle(false, error);
          }
        },
      );
  };

  const beginActivation = () => guard.beginActivation(host.sessionKey);
  return {
    mark: (row) => untracked(() => mark(row)),
    beginActivation: () => untracked(beginActivation),
    reset() {
      untracked(beginActivation);
      hiddenRuns.clear();
    },
  };
}
