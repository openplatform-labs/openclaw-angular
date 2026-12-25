import { computed, signal } from "@angular/core";
import { iconData, type IconName } from "@ui/components/icon-data.ts";
import type {
  SessionManagementActionKind,
  SessionMenuActions,
  SessionMenuActionsState,
} from "@ui/components/session-menu-actions.ts";
import type { CompactSessionMenuView } from "@ui/components/session-menu-compact.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { EDITOR_IDS, EDITOR_LABELS } from "@ui/lib/editor-links.ts";
import { formatTimeMs } from "@ui/lib/format.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { formatCustomSnooze, readCustomSnooze } from "@ui/lib/sessions/custom-snooze.ts";
import { resolveSessionSnoozePresets } from "@ui/lib/sessions/session-snooze-presets.ts";
import { formatSessionSnoozeWakeTime, isSessionSnoozed } from "@ui/lib/sessions/session-snooze.ts";
import type { SessionOwnerMenu } from "../substitutes/session-owner-menu";
import { CustomSnooze } from "./custom-snooze";
import { createSessionAppearance, type SessionAppearance } from "./session-appearance";
import { createSessionCommunicationEntries } from "./session-communication";
import type { SessionMenuEntry, SessionMenuItem } from "./session-menu.types";
import { createSessionOwnerEntries } from "./session-owners";

registerEnglishCatalog(registerSessionMenuEnglish);

type Submenu = Exclude<CompactSessionMenuView, "root">;
type RowOptions = { icon: IconName; label: string; shortcut?: string; title?: string };

/** More groups than this get a search field. */
const GROUP_SEARCH_MIN_COUNT = 8;

const SNOOZE_LABELS = {
  hour: "sessionsView.snoozeHour",
  "three-hours": "sessionsView.snoozeThreeHours",
  evening: "sessionsView.snoozeEvening",
  tomorrow: "sessionsView.snoozeTomorrow",
  "next-week": "sessionsView.snoozeNextWeek",
} as const;

const STANDARD_ITEMS = {
  "copy-session-preview-link": ["sessionsView.copySessionPreviewLink", "link"],
  "copy-markdown": ["sessionsView.copyMarkdown", "fileText"],
  "copy-session-id": ["sessionsView.copySessionId", "copy"],
  "open-new-tab": ["sessionsView.openNewTab", "externalLink"],
  "open-new-window": ["sessionsView.openNewWindow", "monitor"],
  "split-right": ["chat.splitView.splitRight", "columns2"],
  "split-below": ["sessionsView.splitBelow", "panelBottomOpen"],
} as const;

export type SessionMenuEntriesOptions = {
  /** More rows for "Open in", such as the terminal of the chat header. */
  readonly openInExtra?: () => readonly SessionMenuEntry[];
};

/**
 * The parts of a session menu. The menus of the sidebar and of the sessions page put them together
 * with createSessionMenu, the header of a chat adds its own rows between them.
 */
export type SessionMenuEntries = {
  readonly appearance: SessionAppearance;
  readonly customSnooze: CustomSnooze;
  /** Call before a page of the compact menu is shown. Submenus do it on their own. */
  prepareView(view: CompactSessionMenuView): void;
  primary(): readonly SessionMenuEntry[];
  organization(): readonly SessionMenuEntry[];
  advanced(): readonly SessionMenuEntry[];
  deleteAction(): SessionMenuItem;
  /** One page of the compact menu, with the way back. */
  compact(view: CompactSessionMenuView): readonly SessionMenuEntry[];
};

export const separator = (id: string): SessionMenuEntry => ({ kind: "separator", id });

/** The first row of a page of the compact menu. */
export const backRow = (id: "compact:back" | "compact:back-advanced"): SessionMenuItem => ({
  id,
  label: t("common.back"),
  icon: iconData.arrowLeft,
  closeOnSelect: false,
});

/** A row that opens a submenu, or in the compact menu another page. */
export function submenuRow(row: {
  readonly name: string;
  readonly label: string;
  readonly icon: IconName;
  readonly compact: boolean;
  readonly children: () => readonly SessionMenuEntry[];
  readonly disabled?: boolean;
  readonly title?: string;
  readonly shortcut?: string;
  readonly prepare?: () => void;
}): SessionMenuItem {
  const { children, compact, disabled, icon, label, name, prepare, shortcut, title } = row;
  const shared = { label, icon: iconData[icon], title, disabled, closeOnSelect: false };
  return compact
    ? { ...shared, id: `compact:open-${name}`, page: true }
    : { ...shared, id: `submenu:${name}`, shortcut, children, onBeforeShow: prepare };
}

/** Reads signals in all its functions, so call them in a computed or a template. */
export function createSessionMenuEntries(
  actions: SessionMenuActions,
  ownerMenu: Pick<SessionOwnerMenu, "showAssignmentRow" | "snapshot">,
  state: () => SessionMenuActionsState,
  options: SessionMenuEntriesOptions = {},
): SessionMenuEntries {
  const batch = () => state().selectionCount > 1;
  const count = () => ({ count: String(state().selectionCount) });
  const reason = (kind: SessionManagementActionKind) => state().actionDisabledReasons[kind];
  const disabled = (kind: SessionManagementActionKind) =>
    actions.actionDisabled(kind, actions.actionExtraDisabled(kind));

  const appearance = createSessionAppearance(state, actions);
  const customSnooze = new CustomSnooze(actions);
  const owners = createSessionOwnerEntries(actions, ownerMenu, state);
  const communication = createSessionCommunicationEntries(actions, state);
  const groupQuery = signal("");
  /** The times to choose from count from the moment when the list opens. */
  const now = signal(Date.now());

  const prepareView = (view: CompactSessionMenuView) => {
    if (view === "group") {
      groupQuery.set("");
    } else if (view === "icon") {
      appearance.prepare();
    } else if (view === "snooze") {
      now.set(Date.now());
    }
  };

  const item = (
    kind: SessionManagementActionKind,
    { icon, label, shortcut, title }: RowOptions,
  ): SessionMenuItem => ({
    id: kind,
    label,
    icon: iconData[icon],
    shortcut,
    title: reason(kind) ?? title,
    disabled: disabled(kind),
    variant: kind === "delete" ? "danger" : undefined,
    attributes:
      kind === "open-new-tab" || kind === "open-new-window"
        ? { "data-new-tab-action": "" }
        : undefined,
  });
  const submenu = (
    view: Submenu,
    { disabled: off, icon, label, title }: RowOptions & { disabled?: boolean },
  ) =>
    submenuRow({
      name: view,
      label,
      icon,
      title,
      disabled: off,
      compact: state().compact,
      shortcut: view === "icon" ? "i" : undefined,
      children: pages[view],
      prepare: () => prepareView(view),
    });
  const standard = (...kinds: (keyof typeof STANDARD_ITEMS)[]) =>
    kinds.map((kind) => {
      const [label, icon] = STANDARD_ITEMS[kind];
      return item(kind, { icon, label: t(label) });
    });

  const archive = (): SessionMenuItem => {
    const { archiveShortcut, selectionCount, session } = state();
    const { archived, archiving } = session;
    const verb = archived ? "restore" : "archive";
    return {
      ...item("toggle-archived", {
        icon: archived ? "archiveRestore" : "archive",
        label: archiving
          ? t("sessionsView.archiving")
          : batch()
            ? t(`sessionsView.${verb}SessionCount`, count())
            : t(`sessionsView.${verb}Session`),
        shortcut: "a",
      }),
      shortcutAlias:
        archiveShortcut && selectionCount === 1 && !archived
          ? KEYBOARD_SHORTCUT_COMBOS.archiveSession
          : undefined,
    };
  };
  const involvement = (): SessionMenuEntry[] => {
    const hidden = state().session.hiddenFromInvolvingMe;
    return actions.involvementAvailable && !batch() && hidden !== undefined
      ? [
          item("toggle-involving-me", {
            icon: hidden ? "eye" : "eyeOff",
            label: t(hidden ? "sessionsView.showInInvolvingMe" : "sessionsView.hideFromInvolvingMe"),
          }),
        ]
      : [];
  };
  const deleteAction = () =>
    item("delete", {
      icon: "trash",
      label: batch()
        ? t("sessionsView.deleteSessionCount", count())
        : t("sessionsView.deleteSessionMenu"),
      shortcut: "d",
    });

  const groupSearch = computed((): SessionMenuEntry => ({
    kind: "search",
    id: "groups-search",
    search: {
      label: t("sessionsView.searchGroups"),
      query: groupQuery.asReadonly(),
      setQuery: (query) => groupQuery.set(query),
    },
  }));
  const groupPage = (): SessionMenuEntry[] => {
    const { groups, session } = state();
    const fold = (text: string) => text.toLocaleLowerCase().normalize("NFC");
    const terms = fold(groupQuery().trim()).split(/\s+/u);
    const matches = groups.filter((group) => terms.every((term) => fold(group).includes(term)));
    const access = (kind: "move-to-group" | "new-group") => ({
      disabled: actions.actionDisabled(kind),
      title: reason(kind),
    });
    return [
      ...(groups.length > GROUP_SEARCH_MIN_COUNT ? [groupSearch()] : []),
      ...(matches.length === 0 && groups.length > 0
        ? [
            {
              kind: "message" as const,
              id: "groups-empty",
              role: "status" as const,
              label: t("sessionsView.noGroupsMatch"),
            },
          ]
        : []),
      ...matches.map((group) => ({
        id: `move-to-group:${encodeURIComponent(group)}`,
        label: group,
        type: "radio" as const,
        checked: session.category === group,
        ...access("move-to-group"),
      })),
      ...(groups.length > 0 ? [separator("group-actions-divider")] : []),
      ...(session.category
        ? [
            {
              id: "move-to-group:",
              label: t(
                session.categoryClearReturnsToGroups
                  ? "sessionsView.moveBackToGroups"
                  : "sessionsView.removeFromGroup",
              ),
              ...access("move-to-group"),
            },
          ]
        : []),
      { id: "new-group", label: t("sessionsView.newGroup"), ...access("new-group") },
    ];
  };

  const snoozePage = (): SessionMenuEntry[] => {
    const start = new Date(now());
    const access = { disabled: disabled("snooze"), title: reason("snooze") };
    const remembered = readCustomSnooze(actions.customSnoozeKey, now());
    return [
      ...resolveSessionSnoozePresets(start).map(({ id, snoozedUntil }) => ({
        id: `snooze:${snoozedUntil}`,
        label: `${t(SNOOZE_LABELS[id])} · ${
          id === "next-week"
            ? formatSessionSnoozeWakeTime(snoozedUntil, start)
            : formatTimeMs(snoozedUntil)
        }`,
        ...access,
      })),
      ...(remembered === null
        ? []
        : [
            {
              id: "snooze-reuse",
              label: `${t("sessionsView.snoozeCustom")} · ${formatCustomSnooze(remembered)}`,
              ...access,
            },
          ]),
      {
        id: "snooze-custom",
        label: t("sessionsView.snoozeChooseTime"),
        closeOnSelect: false,
        ...access,
      },
      { kind: "custom-snooze", id: "snooze-picker", picker: customSnooze },
    ];
  };

  const openInPage = (): SessionMenuEntry[] => {
    const { navigationAllowed, splitAllowed, worktreePath } = state();
    return [
      ...(navigationAllowed ? standard("open-new-tab", "open-new-window") : []),
      ...(splitAllowed ? standard("split-right", "split-below") : []),
      ...(options.openInExtra?.() ?? []),
      ...(worktreePath
        ? [
            {
              kind: "heading" as const,
              id: "editors-heading",
              label: t("sessionsView.workspaceEditors"),
            },
            ...EDITOR_IDS.map((editor) => ({
              id: `open-in:${editor}`,
              label: EDITOR_LABELS[editor],
              disabled: actions.actionDisabled("open-in"),
            })),
          ]
        : []),
    ];
  };

  const advancedPage = (): SessionMenuEntry[] => {
    const involved = state().involvingMeContext ? [] : involvement();
    return [
      submenu("icon", {
        icon: "palette",
        label: t("sessionsView.setIconColorMenu"),
        disabled: actions.actionDisabled("set-icon") && actions.actionDisabled("set-color"),
        title: reason("set-icon") ?? reason("set-color"),
      }),
      item("fork", {
        icon: "copy",
        label: t("sessionsView.forkSession"),
        shortcut: "f",
        title: state().forkFromLastCompleted
          ? t("sessionsView.forkFromLastCompleted")
          : undefined,
      }),
      submenu("copy", { icon: "copy", label: t("sessionsView.copyDetails") }),
      separator("communication-divider"),
      ...communication(),
      ...(involved.length ? [separator("involvement-divider"), ...involved] : []),
      separator("delete-divider"),
      deleteAction(),
    ];
  };

  const pages: Readonly<Record<Submenu, () => readonly SessionMenuEntry[]>> = {
    advanced: computed(advancedPage),
    "assign-owner": owners,
    copy: computed(() => [
      ...(state().navigationAllowed ? standard("copy-session-preview-link") : []),
      ...standard("copy-markdown", "copy-session-id"),
    ]),
    group: computed(groupPage),
    icon: computed(() => [{ kind: "appearance", id: "appearance", picker: appearance }]),
    "open-in": computed(openInPage),
    snooze: computed(snoozePage),
  };

  const primary = (): SessionMenuEntry[] => {
    const { navigationAllowed, session, splitAllowed, worktreePath } = state();
    const { isChild, pinnable, pinned, placementAction, unread } = session;
    const unreadRow = item("toggle-unread", {
      icon: unread ? "eye" : "circle",
      label: batch()
        ? t(unread ? "sessionsView.markReadCount" : "sessionsView.markUnreadCount", count())
        : t(unread ? "sessionsView.markRead" : "sessionsView.markUnread"),
      shortcut: "u",
    });
    if (batch()) {
      return [unreadRow, archive()];
    }
    return [
      ...(pinnable !== false && !isChild
        ? [
            item("toggle-pin", {
              icon: pinned ? "pinOff" : "pin",
              label: t(pinned ? "sessionsView.unpinSession" : "sessionsView.pinSession"),
              shortcut: "p",
            }),
          ]
        : []),
      item("rename", {
        icon: "edit",
        label: t("sessionsView.renameSessionMenu"),
        shortcut: "r",
      }),
      unreadRow,
      ...(navigationAllowed
        ? [
            item("copy-session-link", {
              icon: "link",
              label: t("sessionsView.copyLink"),
              shortcut: "c",
            }),
          ]
        : []),
      ...(navigationAllowed || splitAllowed || worktreePath || options.openInExtra
        ? [
            submenu("open-in", {
              icon: "externalLink",
              label: t("sessionsView.openInEditorMenu"),
            }),
          ]
        : []),
      ...(placementAction
        ? [
            item("move-session", {
              icon: "cloud",
              label: t(
                placementAction === "dispatch"
                  ? "sessionsView.moveToCloud"
                  : placementAction === "retry"
                    ? "sessionsView.retrySessionMove"
                    : "sessionsView.moveSession",
              ),
            }),
          ]
        : []),
    ];
  };

  const assignment = (): SessionMenuEntry[] => {
    if (!ownerMenu.showAssignmentRow()) {
      return [];
    }
    const { error, loading, owners: choices } = ownerMenu.snapshot();
    const canAssign = choices.length > 1;
    return [
      submenu("assign-owner", {
        icon: "users",
        label: t(!canAssign && loading ? "common.loading" : "sessionsView.assignTo"),
        disabled: canAssign ? actions.actionDisabled("assign-owner") : !error,
        title: reason("assign-owner"),
      }),
    ];
  };
  const snooze = (): SessionMenuEntry[] => {
    if (actions.actionExtraDisabled("snooze")) {
      return [];
    }
    const { snoozedUntil, snoozeTime } = state().session;
    return [
      snoozedUntil !== null && isSessionSnoozed({ snoozedUntil }, snoozeTime ?? Date.now())
        ? item("wake", {
            icon: "clock",
            label: `${t("sessionsView.wakeSession")} · ${formatSessionSnoozeWakeTime(snoozedUntil)}`,
          })
        : submenu("snooze", {
            icon: "clock",
            label: t("sessionsView.snooze"),
            disabled: actions.actionDisabled("snooze"),
            title: reason("snooze"),
          }),
    ];
  };
  const organization = (): SessionMenuEntry[] => {
    const groupRow = submenu("group", {
      icon: "folder",
      label: batch()
        ? t("sessionsView.moveToGroupMenuCount", count())
        : t("sessionsView.moveToGroupMenu"),
      disabled: actions.actionDisabled("move-to-group"),
      title: reason("move-to-group"),
    });
    if (batch()) {
      return [groupRow];
    }
    return [
      ...assignment(),
      groupRow,
      ...(state().session.isChild
        ? [
            item("move-to-top-level", {
              icon: "arrowUpRight",
              label: t("sessionsView.moveToTopLevel"),
            }),
          ]
        : []),
      ...(state().involvingMeContext ? involvement() : []),
      ...snooze(),
      archive(),
    ];
  };

  return {
    appearance,
    customSnooze,
    prepareView,
    primary,
    organization,
    advanced: () => [
      submenu("advanced", { icon: "settings", label: t("sessionsView.advanced") }),
    ],
    deleteAction,
    compact: (view) =>
      view === "root"
        ? []
        : [
            backRow(view === "icon" || view === "copy" ? "compact:back-advanced" : "compact:back"),
            separator("back-divider"),
            ...pages[view](),
          ],
  };
}
