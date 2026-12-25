import { computed, untracked, type Signal, type ValueEqualityFn } from "@angular/core";
import type { SidebarVisibleSections } from "@ui/components/app-sidebar-session-projection.ts";
import type { SidebarSessionMenus } from "../../../shared/session-actions/sidebar/sidebar-session-menus";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import type { SidebarSessions } from "../session-data/sidebar-sessions";

/** One section of the list as `SidebarSessions.list().sections` has it. */
export type RenderableSessionSection = SidebarVisibleSections["sections"][number];

type SessionDataView = Pick<
  SidebarOwner["sessionData"],
  | "childSessionErrorsByParent"
  | "context"
  | "dismissSessionListError"
  | "loadingMoreSessionCatalogIds"
  | "presenceInstanceId"
  | "presencePayload"
  | "retryChildSessions"
  | "sessionCatalogLive"
  | "sessionCatalogRefreshStatus"
  | "sessionCatalogs"
  | "sessionListError"
  | "sessionsLoading"
  | "sessionsResult"
  | "sessionsStartingUp"
  | "wakeSidebarSessions"
>;

type SessionOrganizerView = Pick<
  SidebarOwner["sessionOrganizer"],
  | "archiveSessionWithUndo"
  | "dragOverSession"
  | "draggingSessionKey"
  | "draggingSidebarSection"
  | "finishSessionDrag"
  | "finishSidebarSectionDrag"
  | "handleSessionListDragLeave"
  | "handleSessionListDragOver"
  | "handleSessionListDrop"
  | "handleSidebarZoneDragLeave"
  | "isDraggingChildSession"
  | "isPersonalSessionPin"
  | "leaveSession"
  | "parentDropTarget"
  | "patchSession"
  | "restorePromotionFocus"
  | "sectionDrag"
  | "sectionDragLeave"
  | "sectionHeaders"
  | "sessionDropTarget"
  | "sessionListRemovalDrop"
  | "setPersonalSessionPin"
  | "sidebarSectionDropTarget"
  | "sidebarZoneDropTarget"
  | "startSessionDrag"
  | "startSidebarSectionDrag"
>;

/** The part of the sidebar owner that the session list reads and calls. */
export type SessionListOwner = Pick<
  SidebarOwner,
  | "basePath"
  | "clearSessionSelection"
  | "collapsedSessionSections"
  | "connected"
  | "effectiveSessionSortMode"
  | "effectiveSessionsGrouping"
  | "expandedAgentId"
  | "gatewayPinTime"
  | "gatewayPinWindow"
  | "gatewayTimeForSavedPin"
  | "handleSessionRowClick"
  | "isSessionChildrenExpanded"
  | "isSessionChildrenFullyShown"
  | "loadMoreSidebarSessions"
  | "mainSessionRow"
  | "onNavigate"
  | "presencePeople"
  | "projectHomeSession"
  | "readNewSessionAccess"
  | "readSessionMutationAccess"
  | "requestOpenNewSession"
  | "resetVisibleSessionLimit"
  | "routeOpensDraft"
  | "selectedSessionKeys"
  | "sessionDataContext"
  | "sessionInvolvingMeFilterActive"
  | "sessionOwnerFilterActive"
  | "sessionOwnerFilterId"
  | "sessionOwnerFilterPending"
  | "sessionOwnerOptions"
  | "sessionOwnerSelfId"
  | "sessionOwnershipVisibility"
  | "sessionsGrouping"
  | "sessionsNestProjectGroups"
  | "sessionsShowPreview"
  | "sessionsStatusFilter"
  | "setSessionOwnerFilter"
  | "setVisibleSessionLimit"
  | "showMoreChildren"
  | "sidebarAgentsMode"
  | "sidebarLiveActivity"
  | "sidebarRouteSelection"
  | "sidebarSessionHref"
  | "sidebarSnapshot"
  | "sidebarZone"
  | "toggleSection"
  | "toggleSessionChildren"
  | "toggleSessionMenu"
> & {
  readonly narration: Pick<NonNullable<SidebarOwner["narration"]>, "read"> | null;
  readonly sessionData: SessionDataView;
  readonly sessionOrganizer: SessionOrganizerView;
  readonly sessionProjection: Pick<
    SidebarOwner["sessionProjection"],
    "heldSubtitle" | "resolveSubtitle"
  >;
  readonly sidebarMenus: Pick<SidebarOwner["sidebarMenus"], "openSessionMenu" | "sessionMenu">;
};

/**
 * What every part of the session list takes as `host`. It is the result of
 * `createSidebarSessions` with the menu of a session group:
 *
 *     const { menus, port } = createSidebarMenus();
 *     const sidebar = createSidebarSessions({ host, inputs, menus: port });
 *     menus.bind(sidebar.owner);
 *     readonly host: SessionListHost = { ...sidebar, groupMenu: menus };
 */
export type SessionListHost = Pick<
  SidebarSessions,
  "catalogs" | "list" | "rowRoute" | "routeSelection" | "scroll" | "zone"
> & {
  readonly owner: SessionListOwner;
  select<T>(read: (owner: SessionListOwner) => T, equal?: ValueEqualityFn<T>): Signal<T>;
  /** Reads track signals. */
  readonly pullRequests: Pick<SidebarSessions["pullRequests"], "count" | "summary">;
  readonly groupMenu: Pick<SidebarSessionMenus, "group" | "openSessionGroupMenu">;
};

const publications = new WeakMap<SessionListHost, Signal<object>>();

/** A new value after each publication of the sidebar, shared by all rows. */
export function publication(host: SessionListHost): Signal<object> {
  let changes = publications.get(host);
  if (!changes) {
    changes = host.select(() => ({}));
    publications.set(host, changes);
  }
  return changes;
}

/**
 * Reads the owner again after each publication and whenever `input` changes. The owner mutates in
 * place, so give `equal` where a new object may say the same.
 */
export function ownerReader<A>(host: () => SessionListHost, input: () => A) {
  return <T>(
    read: (owner: SessionListOwner, value: A) => T,
    equal?: ValueEqualityFn<T>,
  ): Signal<T> =>
    computed(
      () => {
        const source = host();
        publication(source)();
        const value = input();
        return untracked(() => read(source.owner, value));
      },
      { equal },
    );
}
