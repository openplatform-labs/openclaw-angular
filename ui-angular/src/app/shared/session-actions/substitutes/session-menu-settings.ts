import { effect, signal } from "@angular/core";
import type { SessionsPatchMutation } from "@openclaw/gateway-protocol";
import { SESSION_COMMUNICATION_MODES } from "@openclaw/gateway-protocol/session-communication";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import { createSessionDetails } from "./session-details";

export type SessionCommunicationMenuAction = {
  kind: "set-communication";
  communication: NonNullable<SessionsPatchMutation["communication"]> | null;
};

type SessionMenuSettingsOptions = {
  context: () => ApplicationContext | undefined;
  readState: () => {
    session: Pick<GatewaySessionRow, "communication" | "effectiveCommunication"> & {
      target?: { key: string; agentId?: string };
      sessionId: string | null;
    };
    selectionCount: number;
  };
  runAction: (action: SessionCommunicationMenuAction) => void;
};

/** Substitute for ui/src/components/session-menu-settings.ts. Needs an injection context. */
export function createSessionMenuSettings(options: SessionMenuSettingsOptions) {
  const active = signal(false);
  const details = createSessionDetails({
    captureScope: () => {
      const context = options.context();
      const connection = context?.sessions.captureConnectionScope();
      return context && connection ? { context, sessions: context.sessions, connection } : null;
    },
    isCurrent: (scope) =>
      options.context() === scope.context &&
      options.context()?.sessions === scope.sessions &&
      scope.sessions.isConnectionScopeCurrent(scope.connection),
    row: () => {
      const { session, selectionCount } = options.readState();
      return selectionCount === 1 && session.target
        ? {
            key: session.target.key,
            sessionId: session.sessionId ?? undefined,
            rowMode: "compact" as const,
          }
        : undefined;
    },
    agentId: (row, scope) =>
      options.readState().session.target?.agentId ??
      parseAgentSessionKey(row.key)?.agentId ??
      scope.context.agentSelection.state.selectedId ??
      "main",
  });
  effect(() => {
    if (active()) {
      options.context();
      options.readState();
      details.synchronize();
    }
  });
  const communicationState = () => {
    const state = options.readState();
    return { ...state, session: details.row() ?? state.session };
  };
  return {
    communicationState,
    get communicationAvailable() {
      return Boolean(communicationState().session.effectiveCommunication);
    },
    /** Throws the error of the last read, if it failed. Tracked. */
    read: details.read,
    readKey: details.readKey,
    open() {
      active.set(true);
      details.synchronize();
    },
    close() {
      active.set(false);
      details.reset();
    },
    handleSelect(value: string): boolean {
      if (value === "reload-settings") {
        details.retry();
        return true;
      }
      if (value === "communication:reset") {
        options.runAction({ kind: "set-communication", communication: null });
        return true;
      }
      if (!value.startsWith("communication:")) {
        return false;
      }
      const [, direction, selected] = value.split(":");
      const mode = SESSION_COMMUNICATION_MODES.find((candidate) => candidate === selected);
      if ((direction === "send" || direction === "receive") && mode) {
        options.runAction({ kind: "set-communication", communication: { [direction]: mode } });
      }
      return true;
    },
  };
}
