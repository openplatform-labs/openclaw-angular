import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { serializeSidebarEntry } from "@ui/app-navigation.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { isSidebarSessionChild } from "@ui/components/app-sidebar-session-parent.ts";
import { resolveCloudWorkerStopAction } from "@ui/components/cloud-worker-stop.ts";
import { sessionMenuReasons } from "@ui/components/session-menu-access.ts";
import type { SessionMenuData } from "@ui/components/session-menu-actions.ts";
import { sessionMenuPlacementAction } from "@ui/components/session-placement-action.ts";
import { openEditor } from "@ui/lib/editor-links.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  canArchiveSessionRow,
  canDeleteSessionRows,
  isPinnableUiSessionRow,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import {
  canCopySessionMarkdown,
  runSessionNavigationAction,
} from "@ui/lib/sessions/session-menu-navigation.ts";
import type { SessionsPageMutationResult } from "@ui/pages/sessions/mutation-runner.ts";
import { pluginSessionMenuActions } from "@ui/plugins/control-ui-actions.ts";
import type { SessionMenuAction, SessionMenuWork } from "./sessions-page.types";

/** What ui/src/pages/sessions/sessions-page-menu.ts hands to the menu. */
export type SessionsPageMenuProps = {
  context: ApplicationContext;
  row: GatewaySessionRow;
  menu: { key: string; sessionId?: string; x: number; y: number };
  trigger: HTMLElement | null;
  disabled: boolean;
  groups: string[];
  work: Promise<SessionMenuWork | null> | null;
  onClose: () => void;
  onAction: (
    action: SessionMenuAction,
    onAdmittedCommand?: (completion: Promise<SessionsPageMutationResult | void>) => void,
  ) => Promise<SessionsPageMutationResult | void> | void;
};

export type SessionManagementMenuState = ReturnType<typeof sessionManagementMenuState>;

export function sessionManagementMenuState(context: ApplicationContext, row: GatewaySessionRow) {
  const gateway = context.gateway.snapshot;
  const agentsList = context.agents.state.agentsList;
  const mainKey = resolveUiConfiguredMainKey({ agentsList, hello: gateway.hello });
  const cloudWorkerStopAction = resolveCloudWorkerStopAction(row.placement);
  const pinnable = isPinnableUiSessionRow(row);
  const session: SessionMenuData = {
    label: normalizeOptionalString(row.label) ?? row.key,
    placementAction: sessionMenuPlacementAction(row, agentsList),
    target: { key: row.key, agentId: row.agentId },
    sessionId: normalizeOptionalString(row.sessionId) ?? null,
    isChild: isSidebarSessionChild(row, context),
    pinned: context.navigation.snapshot.sidebarEntries.includes(
      serializeSidebarEntry({ type: "session", key: row.key }),
    ),
    pinnable,
    snoozedUntil: row.snoozedUntil ?? null,
    unread: row.unread === true,
    hiddenFromInvolvingMe: row.hiddenFromInvolvingMe,
    communication: row.communication,
    effectiveCommunication: row.effectiveCommunication,
    archived: row.archived === true,
    archiving: context.sessions.archiveVisibility(row.key) === "pending",
    category: normalizeOptionalString(row.category) ?? null,
    icon: normalizeOptionalString(row.icon) ?? null,
    color: normalizeOptionalString(row.color) ?? null,
    categoryClearReturnsToGroups: false,
  };
  return {
    session,
    navigationAllowed: true,
    splitAllowed: false,
    copyMarkdownAllowed: canCopySessionMarkdown(gateway),
    actionDisabledReasons: sessionMenuReasons({
      snapshot: gateway,
      placementRow: row,
      requiredProfile: agentsList?.sessionPlacement?.requiredProfile?.id,
      session: { ...row, pinnable },
      cloudWorkerStopAction,
    }),
    forkDisabled: row.modelSelectionLocked === true,
    forkFromLastCompleted: row.hasActiveRun === true,
    archiveAllowed: canArchiveSessionRow(row, mainKey),
    deleteAllowed: canDeleteSessionRows([row], mainKey),
    cloudWorkerStopLabel: cloudWorkerStopAction ? t(cloudWorkerStopAction.copyKey) : "",
    cloudWorkerStopAllowed: Boolean(
      cloudWorkerStopAction &&
      (!cloudWorkerStopAction.blocksActiveRun || row.hasActiveRun !== true) &&
      isGatewayMethodAdvertised(gateway, cloudWorkerStopAction.method) === true,
    ),
    currentOwner: row.owner?.actor ?? null,
    pluginActions: pluginSessionMenuActions(context.plugins, row),
  };
}

/** Runs the actions that only navigate or copy. Returns any other action unhandled. */
export function handleSessionManagementNavigationAction(
  action: SessionMenuAction,
  params: { context: ApplicationContext; row: GatewaySessionRow; isCurrent: () => boolean },
) {
  const { context, row, isCurrent } = params;
  switch (action.kind) {
    case "open-in":
      openEditor(action.editor, action.path);
      return undefined;
    case "copy-session-id":
    case "copy-session-link":
    case "copy-session-preview-link":
    case "copy-markdown":
    case "open-new-tab":
    case "open-new-window":
    case "split-right":
    case "split-below":
      void runSessionNavigationAction(action.kind, {
        context,
        session: row,
        agentId: row.agentId,
        isCurrent,
      });
      return undefined;
    default:
      return action;
  }
}
