import type { SessionManagementAction } from "@ui/components/session-menu-actions.ts";
import type { SessionsPageState as SourceState } from "@ui/pages/sessions/sessions-page-state.types.ts";
import type { SessionsPageMenuProps } from "./session-menu-state";

export type { SessionsPageListBinding } from "@ui/pages/sessions/sessions-page-state.types.ts";

export type SessionMenuAction =
  | Exclude<SessionManagementAction, { kind: "snooze" | "wake" }>
  | { kind: "plugin"; id: string }
  | { kind: "stop-cloud-worker" };

export type SessionMenuWork = { worktreePath: string | null };

export type SessionsPageState = Omit<SourceState, "sessionMenu" | "sessionMenuWork"> & {
  sessionMenu: SessionsPageMenuProps["menu"] | null;
  sessionMenuWork: SessionsPageMenuProps["work"];
};
