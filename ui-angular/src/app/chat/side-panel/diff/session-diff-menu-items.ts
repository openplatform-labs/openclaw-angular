import type { TemplateRef, WritableSignal } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { IconName } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { EDITOR_IDS, EDITOR_LABELS } from "@ui/lib/editor-links.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  MenuEntry,
  MenuItem,
  MenuItemContext,
  MenuSelectEvent,
} from "../../../shared/floating/menu-types";
import { normalizeForSearch } from "./review-tree";
import { sessionDiffIcons } from "./session-diff-icons";
import {
  SessionDiffCommit,
  SessionDiffCopyPath,
  SessionDiffCopyRow,
  SessionDiffJumpPath,
  SessionDiffJumpSearch,
  SessionDiffMergeBase,
  SessionDiffSync,
} from "./session-diff-menu-content";
import type { SessionDiffMenuAction, SessionDiffMenuData } from "./session-diff-menu-types";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

type MenuOf<Kind extends SessionDiffMenuData["kind"]> = Extract<
  SessionDiffMenuData,
  { kind: Kind }
>;

export type SessionDiffMenuPorts = {
  /** Closes the menu and does what the row says. */
  readonly run: (event: MenuSelectEvent, action: SessionDiffMenuAction) => void;
  /** The gateway answers later whether a file can be changed. */
  readonly canEdit: boolean;
  readonly query: WritableSignal<string>;
  readonly fileIcon: TemplateRef<MenuItemContext>;
};

const MODE_LABELS = {
  auto: "chat.sessionDiff.modeAuto",
  unified: "chat.sessionDiff.modeUnified",
  split: "chat.sessionDiff.modeSplit",
} as const;

const separator = (id: string): MenuEntry => ({ kind: "separator", id });

/** Groups with a line between them. Groups without rows are left out. */
const groups = (...parts: readonly (readonly MenuEntry[])[]): MenuEntry[] =>
  parts
    .filter((part) => part.length > 0)
    .flatMap((part, index) => (index === 0 ? part : [separator(`separator-${index}`), ...part]));

/** The rows of a menu of the review. Reads the search, and the language through `t`. */
export function sessionDiffMenuItems(
  menu: SessionDiffMenuData,
  ports: SessionDiffMenuPorts,
): readonly MenuEntry[] {
  const item = (
    id: string,
    label: string,
    action: SessionDiffMenuAction,
    options: Partial<MenuItem> = {},
  ): MenuItem => ({
    id,
    label,
    onSelect: (event) => ports.run(event, action),
    ...options,
  });
  switch (menu.kind) {
    case "jump":
      return jumpItems(menu, ports, item);
    case "file":
      return menu.desktop ? desktopFileItems(menu, ports, item) : fileItems(menu, ports, item);
    case "scope":
      return scopeItems(menu, item);
    case "sync":
      return [
        {
          kind: "content",
          id: "sync",
          content: { component: SessionDiffSync, inputs: { data: menu } },
        },
      ];
    case "view":
      return menu.desktop ? desktopViewItems(menu, item) : viewItems(menu, item);
  }
}

type CreateItem = (
  id: string,
  label: string,
  action: SessionDiffMenuAction,
  options?: Partial<MenuItem>,
) => MenuItem;

function jumpItems(
  menu: MenuOf<"jump">,
  ports: SessionDiffMenuPorts,
  item: CreateItem,
): MenuEntry[] {
  const query = normalizeForSearch(ports.query().trim());
  const matches = menu.paths.flatMap((path, index) =>
    normalizeForSearch(path).includes(query)
      ? [
          item(
            `jump:${index}`,
            path,
            { kind: "jump", path },
            {
              type: "radio",
              checked: path === menu.selected,
              icon: ports.fileIcon,
              content: { component: SessionDiffJumpPath, inputs: { path } },
            },
          ),
        ]
      : [],
  );
  return [
    {
      kind: "content",
      id: "jump-search",
      content: { component: SessionDiffJumpSearch, inputs: { query: ports.query } },
    },
    ...(matches.length > 0
      ? matches
      : [
          {
            kind: "heading" as const,
            id: "no-results",
            label: t("chat.sessionDiff.noMatchingFiles"),
          },
        ]),
  ];
}

function openItem(menu: MenuOf<"file">, item: CreateItem): MenuItem {
  return item(
    "open-file",
    t("chat.sessionDiff.openFile"),
    { kind: "open-file", path: menu.path },
    { disabled: !menu.canOpenFile, icon: sessionDiffIcons.open },
  );
}

/** Where else the file can be seen: in the tree, or in an editor on this computer. */
function locationItems(menu: MenuOf<"file">, item: CreateItem): MenuItem[] {
  const { absolutePath, path } = menu;
  return [
    ...(menu.canReveal
      ? [
          item(
            "reveal-file",
            t("chat.sessionDiff.revealInFileTree"),
            { kind: "reveal-file", path },
            { icon: iconData.folder },
          ),
        ]
      : []),
    ...(absolutePath
      ? [
          {
            id: "open-editor",
            label: t("chat.sessionDiff.openInEditor"),
            icon: iconData.externalLink,
            children: EDITOR_IDS.map((editor) =>
              item(
                `open-editor:${editor}`,
                EDITOR_LABELS[editor],
                { kind: "open-editor", editor, path: absolutePath },
                { icon: menu.desktop ? sessionDiffIcons.editor : undefined },
              ),
            ),
          },
        ]
      : []),
  ];
}

function readingItems(menu: MenuOf<"file">, item: CreateItem): MenuItem[] {
  const { path } = menu;
  return [
    ...(menu.canReadMarkdown
      ? [
          item(
            "reading",
            t("chat.sessionDiff.readMarkdown"),
            { kind: "open-file-view", path, view: "reading" },
            { icon: iconData.eye },
          ),
        ]
      : []),
    ...(menu.canViewSource
      ? [
          item(
            "highlighted",
            t("chat.sessionDiff.readHighlighted"),
            { kind: "open-file-view", path, view: "highlighted" },
            { icon: iconData.codeXml },
          ),
          item(
            "plain",
            t("chat.sessionDiff.readPlain"),
            { kind: "open-file-view", path, view: "plain" },
            { icon: iconData.fileText },
          ),
        ]
      : []),
  ];
}

function editItems(menu: MenuOf<"file">, canEdit: boolean, item: CreateItem): MenuItem[] {
  return canEdit
    ? [
        item(
          "edit",
          t("chat.sessionDiff.editFile"),
          { kind: "open-file-view", path: menu.path, view: "edit" },
          { icon: iconData.pencil },
        ),
      ]
    : [];
}

/** Folding needs regions in the code. Without any, the rows stay in their place and are off. */
function foldItems(menu: MenuOf<"file">, item: CreateItem): MenuItem[] {
  const { canFold, desktop, mobile, path } = menu;
  const icon = (wide: IconName, small: IconName) =>
    desktop ? iconData[wide] : mobile ? iconData[small] : undefined;
  return [
    item(
      "collapse-code",
      t("chat.sessionDiff.collapseCode"),
      { kind: "collapse-code", path },
      { disabled: !canFold, icon: icon("foldVertical", "chevronUp") },
    ),
    item(
      "collapse-functions",
      t("chat.sessionDiff.collapseFunctions"),
      { kind: "collapse-functions", path },
      { disabled: !canFold, icon: icon("listTree", "listTree") },
    ),
    item(
      "expand-code",
      t("chat.sessionDiff.expandCode"),
      { kind: "expand-code", path },
      { disabled: !canFold, icon: icon("chevronsUpDown", "chevronDown") },
    ),
  ];
}

function desktopFileItems(
  menu: MenuOf<"file">,
  ports: SessionDiffMenuPorts,
  item: CreateItem,
): MenuEntry[] {
  const { collapsed, path } = menu;
  const copy: MenuItem = {
    id: "copy-path",
    label: t("chat.sessionDiff.copyPath"),
    closeOnSelect: false,
  };
  return groups(
    [
      {
        kind: "content",
        id: copy.id,
        content: { component: SessionDiffCopyPath, inputs: { path, item: copy } },
      },
      openItem(menu, item),
      ...editItems(menu, ports.canEdit, item),
      item(
        "toggle-file",
        t(collapsed ? "chat.sessionDiff.expandFile" : "chat.sessionDiff.collapseFile"),
        { kind: "toggle-file", path },
        { icon: collapsed ? iconData.chevronsUpDown : sessionDiffIcons.collapseFile },
      ),
    ],
    readingItems(menu, item),
    locationItems(menu, item),
    foldItems(menu, item),
  );
}

function fileItems(
  menu: MenuOf<"file">,
  ports: SessionDiffMenuPorts,
  item: CreateItem,
): MenuEntry[] {
  return groups(
    [
      ...readingItems(menu, item),
      ...editItems(menu, ports.canEdit, item),
      ...foldItems(menu, item),
    ],
    [
      {
        kind: "content",
        id: "path",
        content: {
          component: SessionDiffCopyRow,
          inputs: { value: menu.path, label: t("chat.sessionDiff.copyPath") },
        },
      },
      openItem(menu, item),
      ...locationItems(menu, item),
    ],
  );
}

function scopeItems(menu: MenuOf<"scope">, item: CreateItem): MenuEntry[] {
  const { active, desktop, mobile, result } = menu;
  const commits = (result?.commits ?? []).map((commit, index) =>
    item(
      `scope:commit:${commit.sha}`,
      `${commit.sha} ${commit.subject}`,
      { kind: "scope", value: { scope: "commit", commit: commit.sha } },
      {
        type: "radio",
        checked: active.scope === "commit" && active.commit === commit.sha,
        icon: desktop ? sessionDiffIcons.commit : mobile ? iconData.history : undefined,
        content: {
          component: SessionDiffCommit,
          inputs: { sha: commit.sha, subject: commit.subject, isHead: index === 0 },
        },
      },
    ),
  );
  const base = result?.mergeBase;
  return groups(
    [
      item(
        "scope:all",
        t("chat.sessionDiff.allChanges"),
        { kind: "scope", value: { scope: "all" } },
        {
          type: "radio",
          checked: active.scope === "all",
          icon: desktop ? iconData.gitBranch : mobile ? iconData.fileDiff : undefined,
        },
      ),
      item(
        "scope:uncommitted",
        t("chat.sessionDiff.uncommitted"),
        { kind: "scope", value: { scope: "uncommitted" } },
        {
          type: "radio",
          checked: active.scope === "uncommitted",
          icon: desktop ? sessionDiffIcons.uncommitted : mobile ? iconData.diff : undefined,
        },
      ),
    ],
    desktop && commits.length > 0
      ? [
          {
            id: "commits",
            label: t("chat.sessionDiff.commits"),
            icon: sessionDiffIcons.commit,
            children: commits,
          },
        ]
      : commits,
    base
      ? [
          {
            kind: "content",
            id: "merge-base",
            content: {
              component: SessionDiffMergeBase,
              inputs: { sha: base.sha, subject: base.subject },
            },
          },
        ]
      : [],
  );
}

function syncItem(menu: MenuOf<"view">, item: CreateItem, options?: Partial<MenuItem>): MenuItem[] {
  const { sync, trigger } = menu;
  return sync
    ? [
        item(
          "sync",
          t("chat.sessionDiff.syncLocally"),
          { kind: "sync", data: sync, trigger },
          { icon: iconData.arrowLeftRight, ...options },
        ),
      ]
    : [];
}

function desktopViewItems(menu: MenuOf<"view">, item: CreateItem): MenuEntry[] {
  const { allExpanded, compact, hasFiles, mode = "auto", wordDiffs, wrap } = menu;
  return groups(
    compact
      ? [
          ...(["auto", "unified", "split"] as const).map((value) =>
            item(
              `mode:${value}`,
              t(MODE_LABELS[value]),
              { kind: "mode", value },
              { type: "radio", checked: mode === value, icon: iconData.columns2 },
            ),
          ),
          item(
            "toggle-wrap",
            t("chat.sessionDiff.wrapLines"),
            { kind: "toggle-wrap" },
            { type: "checkbox", checked: wrap, icon: iconData.wrapText },
          ),
        ]
      : [],
    [
      item(
        "word-diffs",
        t("chat.sessionDiff.wordDiffs"),
        { kind: "toggle-word-diffs" },
        { type: "checkbox", checked: wordDiffs !== false, icon: iconData.diff },
      ),
    ],
    compact
      ? [
          item(
            allExpanded ? "collapse-all" : "expand-all",
            t(allExpanded ? "chat.sessionDiff.collapseAll" : "chat.sessionDiff.expandAll"),
            { kind: allExpanded ? "collapse-all" : "expand-all" },
            {
              disabled: !hasFiles,
              icon: allExpanded ? sessionDiffIcons.collapseAll : sessionDiffIcons.expandAll,
            },
          ),
        ]
      : [],
    syncItem(menu, item),
  );
}

function viewItems(menu: MenuOf<"view">, item: CreateItem): MenuEntry[] {
  const { canOpenSync, mobile, split, wrap } = menu;
  const icon = (name: IconName) => (mobile ? iconData[name] : undefined);
  return groups(
    [
      item(
        "collapse-all",
        t("chat.sessionDiff.collapseAll"),
        { kind: "collapse-all" },
        { icon: icon("chevronUp") },
      ),
      item(
        "expand-all",
        t("chat.sessionDiff.expandAll"),
        { kind: "expand-all" },
        { icon: icon("chevronDown") },
      ),
    ],
    [
      item(
        "toggle-wrap",
        t(wrap ? "chat.sessionDiff.disableWrapping" : "chat.sessionDiff.enableWrapping"),
        { kind: "toggle-wrap" },
        { icon: icon("wrapText") },
      ),
      item(
        "toggle-split",
        t(split ? "chat.sessionDiff.switchUnified" : "chat.sessionDiff.switchSplit"),
        { kind: "toggle-split" },
        { icon: icon("columns2") },
      ),
    ],
    mobile ? syncItem(menu, item, { disabled: !canOpenSync }) : [],
  );
}
