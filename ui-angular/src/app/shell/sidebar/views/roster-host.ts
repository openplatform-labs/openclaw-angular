import { isSessionRouteId } from "@ui/app-route-paths.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import type { SessionListHost } from "../sessions/session-list-host";

type RosterOwnerView = Pick<
  SidebarOwner,
  | "activeRouteId"
  | "contextualSidebar"
  | "dismissTransientMenus"
  | "getRouteSessionKey"
  | "navigationView"
  | "navigationVisible"
  | "openMainSession"
  | "selectedAgentMainSessionKey"
  | "visibleHomeSession"
> & {
  readonly sessionData: Pick<
    SidebarOwner["sessionData"],
    "refreshSidebarSessions" | "rosterLoadFailed" | "rosterSnapshot"
  >;
};

/** What the roster of agents reads and calls beside the session list. SidebarHost has all of it. */
export type RosterHost = SessionListHost & { readonly owner: RosterOwnerView };
export type RosterOwner = RosterHost["owner"];

export type RosterCard = {
  readonly id: string;
  readonly name: string;
  readonly avatar: string | null;
  readonly textAvatar: string | null;
  /** One of its sessions runs. */
  readonly activeNow: boolean;
  /** The last thing it said. */
  readonly assistantPreview: string | undefined;
  readonly mainKey: string;
  readonly href: string;
};

/** The agents, or those of the last visit until the Gateway has answered. */
export function readRosterCards(
  { sidebarSnapshot, sessionData, basePath }: RosterOwner,
  context: ApplicationContext,
): RosterCard[] {
  if (sidebarSnapshot) {
    return sidebarSnapshot.cards.map(({ id, name, avatar, textAvatar, mainKey }) => ({
      id,
      name,
      avatar: avatar ?? null,
      textAvatar: textAvatar ?? null,
      activeNow: false,
      assistantPreview: undefined,
      mainKey,
      href: sessionNavigationTarget({
        face: "chat",
        sessionKey: mainKey,
        fallbackAgentId: id,
        basePath,
      }).href,
    }));
  }
  return (sessionData.rosterSnapshot?.cards ?? []).map((card) => ({
    id: card.id,
    name: card.name,
    avatar: card.avatar ?? null,
    textAvatar: card.textAvatar ?? null,
    activeNow: card.activeNow,
    assistantPreview: card.assistantPreview,
    mainKey: card.mainKey,
    href: sessionNavigationTarget({
      context,
      face: "chat",
      sessionKey: card.mainKey,
      agentId: card.id,
    }).href,
  }));
}

/** The page shows this session. */
export const showsSession = (owner: RosterOwner, sessionKey: string): boolean =>
  isSessionRouteId(owner.activeRouteId) &&
  areUiSessionKeysEquivalent(owner.getRouteSessionKey(), sessionKey);
