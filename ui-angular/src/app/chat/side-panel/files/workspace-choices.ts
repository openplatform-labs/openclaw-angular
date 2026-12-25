import type { SessionFilesDisplay } from "@ui/app/settings-contract.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionWorkspaceFilter } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

/** One entry of a group in which exactly one is chosen. */
export type WorkspaceChoice<Id extends string = string> = {
  readonly id: Id;
  readonly label: string;
  readonly checked: boolean;
  choose(): void;
};

const FILTER_LABELS = {
  all: "chat.workspaceFiles.filterAll",
  changed: "chat.workspaceFiles.changed",
  read: "chat.workspaceFiles.read",
  artifacts: "chat.workspaceFiles.desktop.sessionFiles",
} as const satisfies Record<SessionWorkspaceFilter, string>;

export const MOBILE_FILTERS = ["all", "changed", "read", "artifacts"] as const;

export function workspaceFilterChoices(
  filters: readonly SessionWorkspaceFilter[],
  selected: SessionWorkspaceFilter,
  workspace: Pick<SessionWorkspaceProps, "onSetFilter">,
): WorkspaceChoice<SessionWorkspaceFilter>[] {
  return filters.map((filter) => ({
    id: filter,
    label: t(FILTER_LABELS[filter]),
    checked: filter === selected,
    choose: () => workspace.onSetFilter(filter),
  }));
}

export type WorkspaceFilterMenu = {
  /** Names the menu and its present choice. */
  readonly label: string;
  readonly choices: readonly WorkspaceChoice<SessionWorkspaceFilter>[];
};

/** Null when there is nothing to choose, or while the search has the place of the menu. */
export function workspaceFilterMenu(
  filters: readonly SessionWorkspaceFilter[],
  selected: SessionWorkspaceFilter,
  workspace: SessionWorkspaceProps,
): WorkspaceFilterMenu | null {
  if (
    filters.length < 2 ||
    (workspace.presentation !== undefined && workspace.navigation?.searchOpen)
  ) {
    return null;
  }
  return {
    label: `${t("chat.workspaceFiles.filters")}: ${t(FILTER_LABELS[selected])}`,
    choices: workspaceFilterChoices(filters, selected, workspace),
  };
}

const VIEW_LABELS = {
  list: "chat.workspaceFiles.display.viewList",
  grid: "chat.workspaceFiles.display.viewGrid",
} as const satisfies Record<SessionFilesDisplay["view"], string>;

const SORT_LABELS = {
  default: "chat.workspaceFiles.display.sortDefault",
  date: "chat.workspaceFiles.display.sortDate",
  name: "chat.workspaceFiles.display.sortName",
  type: "chat.workspaceFiles.display.sortType",
} as const satisfies Record<SessionFilesDisplay["sort"], string>;

export type SessionFilesDisplayChoices = {
  readonly label: string;
  readonly view: { readonly label: string; readonly choices: readonly WorkspaceChoice[] };
  readonly sort: { readonly label: string; readonly choices: readonly WorkspaceChoice[] };
};

export function sessionFilesDisplayMenu(
  display: SessionFilesDisplay,
  onChange: (display: Partial<SessionFilesDisplay>) => void,
): SessionFilesDisplayChoices {
  return {
    label: t("chat.workspaceFiles.display.label"),
    view: {
      label: t("chat.workspaceFiles.display.view"),
      choices: (["list", "grid"] as const).map((view) => ({
        id: view,
        label: t(VIEW_LABELS[view]),
        checked: display.view === view,
        choose: () => onChange({ view }),
      })),
    },
    sort: {
      label: t("chat.workspaceFiles.display.sortBy"),
      choices: (["default", "date", "name", "type"] as const).map((sort) => ({
        id: sort,
        label: t(SORT_LABELS[sort]),
        checked: display.sort === sort,
        choose: () => onChange({ sort }),
      })),
    },
  };
}
