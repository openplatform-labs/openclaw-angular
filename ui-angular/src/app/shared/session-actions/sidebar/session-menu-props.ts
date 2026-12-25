import { computed, type Signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import { findActiveSidebarLineageRow } from "@ui/components/app-sidebar-session-lookup.ts";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { sessionMenuReasons } from "@ui/components/session-menu-access.ts";
import type { SessionMenuData } from "@ui/components/session-menu-actions.ts";
import { moveSessionFromMenu } from "@ui/components/session-menu-move.ts";
import {
  createNestedSession,
  isCreatingNestedSession,
  runBatchSessionAction,
  runSessionAction,
} from "@ui/components/session-organizer-menu.runtime.ts";
import { sessionMenuPlacementAction } from "@ui/components/session-placement-action.ts";
import { openEditor } from "@ui/lib/editor-links.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { sidebarReturnSection } from "@ui/lib/sessions/grouping.ts";
import {
  canArchiveSessionRow,
  canDeleteSessionRows,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import {
  canCopySessionMarkdown,
  canSplitSessionView,
  runSessionNavigationAction,
} from "@ui/lib/sessions/session-menu-navigation.ts";
import { canPromoteSidebarSession } from "@ui/lib/sessions/sidebar-placement.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  pluginSessionMenuActions,
  runControlUiPluginAction,
} from "@ui/plugins/control-ui-actions.ts";
import type { SidebarOwner } from "../../../shell/sidebar/session-data/sidebar-owner";
import type { SidebarSessions } from "../../../shell/sidebar/session-data/sidebar-sessions";
import type {
  SessionMenuAction,
  SessionMenuProps,
  SessionMenuReasons,
} from "../menu/session-menu.types";
import type { OpenSidebarSessionMenu, SidebarSessionMenus } from "./sidebar-session-menus";

/**
 * What the open session menu of the sidebar shows and does, for the row it was opened on or for
 * all selected rows. Null while it is closed. It follows the rows, so what a row allows is always
 * decided on its present state.
 */
export function createSessionMenuProps(
  sidebar: Pick<SidebarSessions, "owner" | "select">,
  menus: SidebarSessionMenus,
): Signal<SessionMenuProps | null> {
  const published = sidebar.select(() => ({}));
  return computed(() => {
    const menu = menus.session();
    if (!menu) {
      return null;
    }
    published();
    return readSessionMenuProps(sidebar.owner, menus, menu);
  });
}

function readSessionMenuProps(
  owner: SidebarOwner,
  menus: SidebarSessionMenus,
  menu: OpenSidebarSessionMenu,
): SessionMenuProps {
  const context = owner.sessionDataContext;
  const { snapshot } = context.gateway;
  const { agentsList } = context.agents.state;
  const session = currentSession(owner, menu);
  const batch = selectedRows(owner, session);
  const rows = batch ?? [session];
  const mainKey = resolveUiConfiguredMainKey({ agentsList, hello: snapshot.hello });
  const placementRow = placementSession(owner, menu);
  const pluginRow = pluginSession(owner, menu);
  const stop = session.cloudWorkerStopAction;
  const reasons = blockReasons(owner, session, batch, placementRow);

  const allUnread = rows.every(
    (row) => row.unread || (row.subagentSummary?.unreadHiddenRuns?.length ?? 0) > 0,
  );
  const category = rows.every((row) => (row.category ?? null) === (rows[0]?.category ?? null))
    ? (rows[0]?.category ?? null)
    : null;
  const data: SessionMenuData = {
    label: session.label,
    placementAction: sessionMenuPlacementAction(placementRow, agentsList),
    target: { key: session.key, agentId: session.agentId },
    sessionId: session.sessionId ?? null,
    isChild: canPromoteSidebarSession(session),
    pinned: owner.sessionOrganizer.isPersonalSessionPin(session.key),
    pinnable: session.pinnable,
    unread: allUnread,
    hiddenFromInvolvingMe: session.hiddenFromInvolvingMe,
    communication: session.communication,
    effectiveCommunication: session.effectiveCommunication,
    archived: rows.every((row) => row.archived === true),
    snoozedUntil: session.snoozedUntil ?? null,
    snoozeTime: owner.gatewayTimeForSavedPin(session),
    archiving: rows.some((row) => context.sessions.archiveVisibility(row.key) === "pending"),
    category,
    icon: batch ? null : (session.icon ?? null),
    color: batch ? null : (session.color ?? null),
    categoryClearReturnsToGroups:
      category !== null &&
      rows.every((row) => sidebarReturnSection(row, owner.sessionsGrouping) === "groups"),
  };
  const closeThis = () => {
    if (menus.session() === menu) {
      menus.closeSessionMenu();
    }
  };

  return {
    session: data,
    involvingMeContext: owner.sessionInvolvingMeFilterActive,
    selectionCount: rows.length,
    compact: isMobileNavLayout(),
    anchor: menu,
    trigger: menu.trigger,
    disabled: false,
    actionDisabledReasons: reasons,
    navigationAllowed: true,
    copyMarkdownAllowed: canCopySessionMarkdown(snapshot),
    splitAllowed: canSplitSessionView(),
    nestedSession: {
      creating: isCreatingNestedSession(owner.sessionOrganizer, snapshot.client, session.key),
      disabledReason: reasons.fork,
      onCreate: () =>
        void createNestedSession(owner.sessionOrganizer, currentSession(owner, menu)).finally(
          closeThis,
        ),
    },
    forkDisabled: owner.sessionData.sessionsLoading || session.modelSelectionLocked,
    forkFromLastCompleted: session.gatewayHasActiveRun ?? session.hasActiveRun,
    snoozeAllowed: true,
    archiveAllowed: rows.every((row) => canArchiveSessionRow(row, mainKey)),
    deleteAllowed: canDeleteSessionRows(rows, mainKey),
    cloudWorkerStopAllowed: Boolean(
      !batch &&
      stop &&
      (!stop.blocksActiveRun || !session.hasActiveRun) &&
      isGatewayMethodAdvertised(snapshot, stop.method) === true,
    ),
    cloudWorkerStopLabel: t(stop?.copyKey ?? "sessionsView.stopWorker"),
    groups: owner.knownSessionGroups(),
    currentOwner: session.owner?.actor ?? null,
    work: batch ? null : menus.work(),
    pluginActions: !batch && pluginRow ? pluginSessionMenuActions(context.plugins, pluginRow) : [],
    onClose: closeThis,
    onAction: (action) => {
      if (batch) {
        void runBatchSessionAction(owner.sessionOrganizer, action, batch, allUnread);
      } else {
        runAction(owner, menus, menu, action);
      }
    },
  };
}

function runAction(
  owner: SidebarOwner,
  menus: SidebarSessionMenus,
  menu: OpenSidebarSessionMenu,
  action: SessionMenuAction,
): void {
  const context = owner.sessionDataContext;
  const { signal } = menus;
  const session = currentSession(owner, menu);
  const { selectedAgentId } = owner.getSessionNavigationState();
  switch (action.kind) {
    case "open-in":
      openEditor(action.editor, action.path);
      break;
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
        session,
        agentId: selectedAgentId,
        isCurrent: () =>
          owner.sessionDataContext === context &&
          owner.getSessionNavigationState().selectedAgentId === selectedAgentId,
      });
      break;
    case "move-session": {
      const row = placementSession(owner, menu);
      const generation = owner.sessionData.sessionScopeGeneration;
      if (row) {
        void moveSessionFromMenu({
          context,
          row,
          fallbackAgentId: session.agentId ?? selectedAgentId,
          currentRow: () => placementSession(owner, menu),
          isCurrent: () =>
            !signal.aborted &&
            owner.sessionDataContext === context &&
            owner.sessionData.sessionScopeGeneration === generation,
        });
      }
      break;
    }
    case "plugin":
      void runControlUiPluginAction({
        runtime: context.plugins,
        id: action.id,
        placement: "session",
        sessionKey: menu.session.key,
        session: pluginSession(owner, menu),
        signal,
      }).catch((error: unknown) => {
        if (!signal.aborted) {
          showToast({ severity: "error", message: formatUiError(error) });
        }
      });
      break;
    default:
      void runSessionAction(owner.sessionOrganizer, session, action, menu.trigger);
  }
}

/** The present row of the session, or the one the menu was opened on when it is another session. */
function currentSession(owner: SidebarOwner, menu: OpenSidebarSessionMenu): SidebarRecentSession {
  const current = owner.findSidebarMenuSessionByKey(menu.session.key);
  return current && current.sessionId === menu.session.sessionId ? current : menu.session;
}

function pluginSession(
  owner: SidebarOwner,
  { session }: OpenSidebarSessionMenu,
): GatewaySessionRow | undefined {
  return owner.sessionData.sessionsResult?.sessions.find(
    (row) => row.key === session.key && row.sessionId === session.sessionId,
  );
}

function placementSession(
  owner: SidebarOwner,
  menu: OpenSidebarSessionMenu,
): GatewaySessionRow | undefined {
  const { key, sessionId } = menu.session;
  const row =
    findActiveSidebarLineageRow(owner.sessionData, key) ??
    pluginSession(owner, menu) ??
    Object.values(owner.sessionData.sessionResultsByAgent)
      .flatMap((result) => result.sessions)
      .find((candidate) => candidate.key === key) ??
    owner.pinnedSessions.observedRow(key);
  return row?.sessionId === sessionId ? row : undefined;
}

/** All selected rows in the order on screen, when the row of the menu is one of several. */
function selectedRows(
  owner: SidebarOwner,
  session: SidebarRecentSession,
): SidebarRecentSession[] | null {
  const selected = owner.selectedSessionKeys;
  if (selected.size < 2 || !selected.has(session.key)) {
    return null;
  }
  const remaining = new Set(selected);
  const rows = owner.visibleSessionRowsInOrder().filter((row) => remaining.delete(row.key));
  if (remaining.size) {
    for (const row of owner.sessionProjection.mountedCatalogRows(owner.catalogSessionRows())) {
      if (row && remaining.delete(row.key)) {
        rows.push(row);
      }
    }
  }
  return rows.length > 1 && !remaining.has(session.key) ? rows : null;
}

function blockReasons(
  owner: SidebarOwner,
  session: SidebarRecentSession,
  batchRows: SidebarRecentSession[] | null,
  placementRow: GatewaySessionRow | undefined,
): SessionMenuReasons {
  const context = owner.sessionDataContext;
  const { snapshot } = context.gateway;
  const assignment = owner.readSessionMutationAccess({
    method: "sessions.assignOwner",
    missingScopeReasonKey: "sessionsView.assignPermissionDenied",
    params: {
      key: session.key,
      owner: { type: "human", id: snapshot.selfUser?.id ?? "profile" },
    },
    requiredScope: "operator.write",
  });
  return {
    ...sessionMenuReasons({
      snapshot,
      placementRow,
      requiredProfile: context.agents.state.agentsList?.sessionPlacement?.requiredProfile?.id,
      session,
      batchRows,
      cloudWorkerStopAction: session.cloudWorkerStopAction,
    }),
    ...(assignment.allowed ? {} : { "assign-owner": assignment.reason }),
    ...(owner.connected ? {} : { plugin: t("sessionsView.actionRequiresConnection") }),
  };
}
