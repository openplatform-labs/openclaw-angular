import { computed, inject } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { EMPTY_SESSION_MENU_DATA } from "@ui/components/session-menu-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { HeaderMenuAction } from "@ui/pages/chat/chat-pane-session-menu-contract.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type {
  SessionExtraAction,
  SessionMenu as ChatSessionMenu,
  SessionMenuModel,
} from "../../../pages/chat/session-features/session-menu";
import {
  createSessionMenu,
  type SessionMenu,
  type SessionMenuOptions,
} from "../menu/session-menu";
import { separator, submenuRow } from "../menu/session-menu-entries";
import type { SessionMenuEntry, SessionMenuProps } from "../menu/session-menu.types";
import { ownerMenuOf } from "../substitutes/session-owner-menu";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

const EXTRA = "quick:";
const VIEW = "view:";

export type ChatSessionMenuOptions = {
  /** Where the menu opens. A new object is a newly opened menu. */
  readonly anchor: () => SessionMenuProps["anchor"];
  readonly trigger?: () => HTMLElement | null;
  readonly compact: () => boolean;
  /** The rows above those of the session: command palette, details, sharing, layout, versions. */
  readonly leading?: () => readonly SessionMenuEntry[];
  /** Handles the rows of `leading` and of `pages`. */
  readonly select?: (id: string) => boolean;
  readonly pages?: SessionMenuOptions["pages"];
  onClose(): void;
};

/**
 * The session menu in the header of a chat. The session, its actions and their reasons are those
 * of the pane; this only puts them into the menu. Needs an injection context.
 */
export function createChatSessionMenu(
  menu: ChatSessionMenu,
  options: ChatSessionMenuOptions,
): SessionMenu {
  const { gateway } = inject(APPLICATION_CONTEXT);
  const run = (action: HeaderMenuAction) => void menu.run(action);
  const props = computed((): SessionMenuProps => ({
    ...sessionProps(menu.model()),
    anchor: options.anchor(),
    trigger: options.trigger?.() ?? null,
    compact: options.compact(),
    onClose: options.onClose,
    onAction: run,
  }));
  const viewPage = computed((): readonly SessionMenuEntry[] => [
    ...menu.viewOptions().map((option) => ({
      id: `${VIEW}${option.id}`,
      label: option.label,
      type: "checkbox" as const,
      checked: option.checked,
      disabled: option.disabledReason !== undefined,
      title: option.disabledReason,
      closeOnSelect: false,
    })),
    ...(menu.preferencesBrowserOnly()
      ? [
          {
            kind: "message" as const,
            id: "browser-only",
            role: "status" as const,
            label: t("quickSettings.personal.browserOnly"),
          },
        ]
      : []),
  ]);
  const extra = (row: SessionExtraAction): SessionMenuEntry => ({
    id: `${EXTRA}${row.id}`,
    label: row.label,
    icon: iconData[row.icon],
    variant: row.danger ? "danger" : undefined,
    disabled: row.disabled,
    title: row.description,
  });

  const created: SessionMenu = createSessionMenu(props, {
    ownerMenu: ownerMenuOf(
      { choices: menu.owners, load: () => menu.opened() },
      () => gateway,
    ),
    openInExtra: () => {
      const reason = menu.model()?.blockReasons["continue-in-terminal"];
      return [
        {
          id: "continue-in-terminal",
          label: t("chat.sessionHeader.continueInTerminal.action"),
          icon: iconData.terminal,
          disabled: reason !== undefined,
          title: reason,
        },
      ];
    },
    pages: { ...options.pages, view: viewPage },
    root: (entries) => [
      ...(options.leading?.() ?? []),
      submenuRow({
        name: "view",
        label: t("chat.view.menu"),
        icon: "eye",
        compact: options.compact(),
        children: viewPage,
      }),
      separator("view-divider"),
      ...entries.primary(),
      separator("primary-divider"),
      ...entries.organization(),
      ...(menu.model()?.extraActions ?? []).map(extra),
      separator("organization-divider"),
      ...entries.advanced(),
    ],
    select: (id) => {
      if (id.startsWith(VIEW)) {
        menu
          .viewOptions()
          .find((option) => id === `${VIEW}${option.id}` && option.disabledReason === undefined)
          ?.toggle();
        return true;
      }
      if (id.startsWith(EXTRA)) {
        const row = menu.model()?.extraActions.find((entry) => id === `${EXTRA}${entry.id}`);
        if (row && !row.disabled) {
          created.close();
          run(row.action);
        }
        return true;
      }
      if (id === "continue-in-terminal") {
        if (!menu.model()?.blockReasons[id]) {
          created.close();
          run({ kind: id });
        }
        return true;
      }
      return options.select?.(id) ?? false;
    },
  });
  return created;
}

type FromModel = Omit<
  SessionMenuProps,
  "anchor" | "trigger" | "compact" | "onClose" | "onAction"
>;

/** Without a session every action is disabled. */
function sessionProps(model: SessionMenuModel | null): FromModel {
  return {
    session: model?.session ?? EMPTY_SESSION_MENU_DATA,
    selectionCount: 1,
    disabled: model === null,
    actionDisabledReasons: model?.blockReasons ?? {},
    navigationAllowed: true,
    copyMarkdownAllowed: model?.copyMarkdownAllowed ?? false,
    splitAllowed: model?.splitAllowed ?? false,
    forkDisabled: model?.forkDisabled ?? true,
    forkFromLastCompleted: model?.forkFromLastCompleted ?? false,
    archiveAllowed: model?.archiveAllowed ?? false,
    archiveShortcut: model?.archiveShortcut ?? false,
    snoozeAllowed: true,
    deleteAllowed: model?.deleteAllowed ?? false,
    groups: model?.groups ?? [],
    currentOwner: model?.currentOwner ?? null,
    work: { worktreePath: model?.worktreePath ?? null },
    // The header has its own rows for these.
    nestedSession: null,
    pluginActions: [],
    cloudWorkerStopAllowed: false,
  };
}
