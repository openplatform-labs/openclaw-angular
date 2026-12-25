import { computed, type Signal } from "@angular/core";
import { iconData, type IconName } from "@ui/components/icon-data.ts";
import {
  archiveSessionGroupFromMenu,
  createSessionGroup,
  deleteSessionGroupFromMenu,
  editSessionGroupDefaults,
  renameSessionGroupFromMenu,
} from "@ui/components/session-organizer-menu.runtime.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import type { SidebarOwner } from "../../../shell/sidebar/session-data/sidebar-owner";
import type { SidebarSessions } from "../../../shell/sidebar/session-data/sidebar-sessions";
import type { MenuEntry } from "../../floating/menu-types";
import type { SidebarSessionMenus } from "./sidebar-session-menus";

registerEnglishCatalog(registerSessionMenuEnglish);

const METHODS = {
  "group-defaults": "sessions.groups.update",
  "rename-group": "sessions.groups.rename",
  "new-group": "sessions.groups.create",
  "archive-group": "sessions.patchMany",
  "delete-group": "sessions.groups.delete",
} as const;
type GroupAction = keyof typeof METHODS;

/** The menu of a session group, for `app-menu` as it is. */
export type SessionGroupMenu = {
  /** A new object is a newly opened menu. */
  readonly anchor: { readonly x: number; readonly y: number };
  readonly trigger: HTMLElement | null;
  readonly group: string;
  readonly label: string;
  readonly entries: readonly MenuEntry[];
  select(id: string): void;
  close(options?: { restoreFocus?: boolean }): void;
};

export function createGroupMenu(
  sidebar: Pick<SidebarSessions, "owner" | "select">,
  menus: SidebarSessionMenus,
): Signal<SessionGroupMenu | null> {
  const published = sidebar.select(() => ({}));
  const { owner } = sidebar;
  return computed(() => {
    const menu = menus.group();
    if (!menu) {
      return null;
    }
    published();
    const reasons = groupReasons(owner);
    return {
      anchor: menu,
      trigger: menu.trigger,
      group: menu.group,
      label: t("sessionsView.groupMenu", { group: menu.group }),
      entries: groupEntries(owner, reasons),
      select: (id) => {
        const action = GROUP_ACTIONS.find((candidate) => candidate === id);
        if (action && owner.connected && !groupReasons(owner)[action]) {
          menus.closeSessionGroupMenu({ restoreFocus: true });
          runGroupAction(owner, menu.group, action);
        }
      },
      close: (options) => {
        if (menus.group() === menu) {
          menus.closeSessionGroupMenu(options);
        }
      },
    };
  });
}

const GROUP_ACTIONS: readonly GroupAction[] = [
  "group-defaults",
  "rename-group",
  "new-group",
  "archive-group",
  "delete-group",
];

const groupsStatus = (owner: SidebarOwner) => owner.sessionDataContext.sessions.groupsStatus();

function groupReasons(owner: SidebarOwner): Partial<Record<GroupAction, string>> {
  const reasons: Partial<Record<GroupAction, string>> = {};
  for (const action of GROUP_ACTIONS) {
    const access = readSessionMethodAccess(owner.sessionDataContext.gateway.snapshot, {
      method: METHODS[action],
      requiredScope: "operator.write",
    });
    if (!access.allowed) {
      reasons[action] = access.reason;
    }
  }
  const status = groupsStatus(owner);
  if (status !== "ready" && status !== "unavailable") {
    reasons["group-defaults"] ??= t("common.loading");
  }
  return reasons;
}

function groupEntries(
  owner: SidebarOwner,
  reasons: Partial<Record<GroupAction, string>>,
): MenuEntry[] {
  const item = (id: GroupAction, label: string, icon: IconName, danger = false): MenuEntry => ({
    id,
    label,
    icon: iconData[icon],
    variant: danger ? "danger" : undefined,
    disabled: !owner.connected || reasons[id] !== undefined,
    title: reasons[id],
  });
  const defaults = t("sessionsView.groupDefaultsMenu");
  return [
    item(
      "group-defaults",
      groupsStatus(owner) === "unavailable" ? `${t("common.retry")}: ${defaults}` : defaults,
      "settings",
    ),
    item("rename-group", t("sessionsView.renameGroupMenu"), "edit"),
    item("new-group", t("sessionsView.newGroup"), "folder"),
    { kind: "separator", id: "separator" },
    item("archive-group", t("sessionsView.archiveGroupMenu"), "archive", true),
    item("delete-group", t("sessionsView.deleteGroupMenu"), "trash", true),
  ];
}

function runGroupAction(owner: SidebarOwner, group: string, action: GroupAction): void {
  const { sessionOrganizer } = owner;
  switch (action) {
    case "group-defaults":
      if (groupsStatus(owner) === "unavailable") {
        const { sessions } = owner.sessionDataContext;
        sessions.groupsInvalidate();
        void sessions.groupsLoad();
      } else {
        void editSessionGroupDefaults(sessionOrganizer, group);
      }
      break;
    case "rename-group":
      void renameSessionGroupFromMenu(sessionOrganizer, group);
      break;
    case "new-group":
      void createSessionGroup(sessionOrganizer);
      break;
    case "archive-group":
      void archiveSessionGroupFromMenu(sessionOrganizer, group);
      break;
    case "delete-group":
      void deleteSessionGroupFromMenu(sessionOrganizer, group);
      break;
    default:
      action satisfies never;
  }
}
