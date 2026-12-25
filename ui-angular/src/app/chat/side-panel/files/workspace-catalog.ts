import { afterRenderEffect, computed, untracked, type Signal } from "@angular/core";
import {
  SESSION_FILES_DISPLAY_DEFAULTS,
  type SessionFilesDisplay,
} from "@ui/app/settings-contract.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  projectWorkspaceCatalog,
  workspaceCatalogChildren,
  workspaceCatalogFilters,
  workspaceCatalogSearch,
  workspaceSessionFiles,
  type WorkspaceCatalogFile,
  type WorkspaceCatalogRow,
} from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import {
  orderSessionFiles,
  type SessionFileEntry,
} from "@ui/pages/chat/components/chat-session-workspace-session-files.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import {
  hasTranscriptAttachments,
  representedArtifactIds,
} from "@ui/pages/chat/components/chat-transcript-attachments.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";
import { createScrollRestore } from "./restore-scroll";
import {
  createTranscriptAttachmentsView,
  type TranscriptAttachmentsView,
} from "./transcript-attachments";
import {
  sessionFilesDisplayMenu,
  workspaceFilterMenu,
  type SessionFilesDisplayChoices,
  type WorkspaceFilterMenu,
} from "./workspace-choices";
import { createWorkspaceRead, type WorkspaceRead } from "./workspace-read";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

export type WorkspaceCatalogElements = {
  searchField: () => HTMLInputElement | null | undefined;
  /** Opens the search. Not present in the plain catalog. */
  searchButton?: () => HTMLElement | null | undefined;
  /** The scroll container of the file tree. */
  tree: () => HTMLElement | null | undefined;
  /** The scroll container of the session files. */
  session: () => HTMLElement | null | undefined;
};

export type WorkspaceGroup = {
  /** Null when the group has no heading and is always open. */
  readonly heading: string | null;
  readonly expanded: boolean;
  toggle(): void;
};

export type WorkspaceCatalog = {
  /** Without a presentation: flat folders and buttons on each file, instead of a tree with tabs. */
  readonly plain: Signal<boolean>;
  readonly treeVisible: Signal<boolean>;
  readonly read: Signal<WorkspaceRead>;
  /** False while there is nothing to show but the state of the read. */
  readonly hasContents: Signal<boolean>;
  retry(): void;

  /** The path of the workspace. Only in the plain catalog. */
  readonly rootPath: Signal<string | null>;
  /** The open folder, when it is shown as a page of its own. */
  readonly folder: Signal<{ readonly path: string; readonly rootLabel: string } | null>;
  readonly filterMenu: Signal<WorkspaceFilterMenu | null>;
  readonly displayMenu: Signal<SessionFilesDisplayChoices | null>;
  readonly display: Signal<SessionFilesDisplay>;

  readonly search: {
    /** The search field is on screen. */
    readonly open: Signal<boolean>;
    readonly query: Signal<string>;
    /** A list of results takes the place of the tree. Null in the plain catalog. */
    readonly results: Signal<readonly (WorkspaceCatalogFile & { directory?: boolean })[] | null>;
    /** Attachments of the conversation that match. */
    readonly attachments: TranscriptAttachmentsView;
    readonly truncated: Signal<boolean>;
    readonly empty: Signal<boolean>;
    show(): void;
    /** Closes the search and returns the focus to what is on screen afterwards. */
    close(): void;
    setQuery(query: string): void;
    keydown(event: KeyboardEvent): void;
  };

  /** Files of the session and attachments of the conversation. Null when there are none. */
  readonly session: Signal<(WorkspaceGroup & { entries: readonly SessionFileEntry[] }) | null>;
  readonly sessionNotice: TranscriptAttachmentsView["notice"];

  /** The files of the workspace. Null when the filter or the read leaves none. */
  readonly project: Signal<
    | (WorkspaceGroup & {
        readonly path: string;
        readonly rows: readonly WorkspaceCatalogRow[];
        readonly truncated: boolean;
        /** Names the search that the flat rows answer. */
        readonly resultsFor: string | null;
        /** The rows are on screen, so they can be measured. */
        readonly active: boolean;
      })
    | null
  >;
  /** The rows of each folder, by path. */
  readonly childrenByPath: Signal<ReadonlyMap<string, readonly WorkspaceCatalogRow[]>>;
  /** Goes one folder up. Only in the plain catalog. */
  readonly parentPath: Signal<string | null>;
  readonly folderUnavailable: Signal<boolean>;
  readonly noFiles: Signal<boolean>;
  scrolled(area: "tree" | "session", top: number): void;
};

/** The file catalog of the desktop, and the plain catalog of sessions without a presentation. */
export function createWorkspaceCatalog(
  workspace: () => SessionWorkspaceProps,
  elements: WorkspaceCatalogElements,
  options?: AdapterOptions & { presented?: () => boolean },
): WorkspaceCatalog {
  const injector = adapterInjector(createWorkspaceCatalog, options);
  const presented = options?.presented ?? (() => true);
  const read = createWorkspaceRead(workspace, { injector });

  const plain = computed(() => workspace().presentation === undefined);
  const placement = computed(() => (plain() ? "session" : "project"));
  const list = computed(() => workspace().list);
  const query = computed(() => workspace().browserSearch);
  const hasQuery = computed(() => query().trim() !== "");
  const root = computed(() => workspace().browserPath);
  const folderView = computed(() => workspace().folderView === true);
  const attachments = computed(() => workspace().transcriptAttachments);
  const searchOpen = computed(() => workspace().navigation?.searchOpen === true);
  const treeVisible = computed(() => plain() || workspace().navigation?.treeVisible !== false);
  const sessionExpanded = computed(() => workspace().navigation?.sessionExpanded !== false);
  /** Results take the place of the tree. The plain catalog filters its own list instead. */
  const searching = computed(() => (plain() ? hasQuery() : searchOpen()));
  const display = computed(() =>
    plain()
      ? SESSION_FILES_DISPLAY_DEFAULTS
      : (workspace().sessionFilesDisplay ?? SESSION_FILES_DISPLAY_DEFAULTS),
  );

  // The store publishes often. The catalog is only built again for another listing.
  const directoryBrowsers = computed(
    () =>
      plain()
        ? []
        : Object.values(workspace().directories ?? {})
            .map((directory) => directory.browser)
            .filter((browser) => browser !== undefined),
    { equal: sameScope },
  );
  const catalog = computed(() => projectWorkspaceCatalog(list(), directoryBrowsers(), placement()));
  const projectByPath = computed(
    () =>
      new Map([...catalog().project.values()].map((row) => [row.workspacePath ?? row.path, row])),
  );
  const filters = computed(() =>
    plain()
      ? workspaceCatalogFilters({ project: new Map(), session: catalog().session })
      : folderView()
        ? workspaceCatalogFilters({ project: projectByPath(), session: catalog().session }, root())
        : catalog().filters,
  );
  const filter = computed(() => {
    const selected = workspace().filter;
    return filters().includes(selected) ? selected : "all";
  });

  const directoryBrowser = (path: string) => {
    const { directories } = workspace();
    const listed = list()?.browser;
    return (
      (plain() ? undefined : directories?.[path]?.browser) ??
      ((plain() || !listed?.search) && listed?.path === path ? listed : undefined)
    );
  };
  const childrenByPath = computed(() =>
    workspaceCatalogChildren({ project: projectByPath() }, filter(), plain() ? root() : undefined),
  );
  const rootRows = computed(() => childrenByPath().get(root()) ?? []);
  const rootExpanded = computed(() =>
    (workspace().navigation?.expandedPaths ?? [""]).includes(root()),
  );

  const representedArtifacts = computed(() =>
    representedArtifactIds(attachments()?.entries, query()),
  );
  const searchResults = computed(() =>
    workspaceCatalogSearch(list(), query(), placement()).filter(
      (file) => plain() || !file.artifactId || !representedArtifacts().has(file.artifactId),
    ),
  );
  const searchTruncated = computed(() => {
    const search = query().trim().toLowerCase();
    const browser = list()?.browser;
    return (
      (!plain() || filter() === "all") &&
      search !== "" &&
      browser?.truncated === true &&
      browser.search?.toLowerCase() === search
    );
  });

  const sessionFiles = computed(() =>
    folderView()
      ? []
      : workspaceSessionFiles(
          plain() && searching()
            ? {
                ...catalog(),
                session: searchResults().filter((file) => file.origin === "session"),
              }
            : catalog(),
          filter(),
        ),
  );
  const attachmentsVisible = computed(
    () =>
      !plain() && !folderView() && filter() === "all" && hasTranscriptAttachments(attachments()),
  );
  const sessionAttachments = createTranscriptAttachmentsView(
    () =>
      presented() && treeVisible() && sessionExpanded() && !searchOpen() && attachmentsVisible()
        ? attachments()
        : null,
    () => "",
    { injector },
  );
  const matchingAttachments = createTranscriptAttachmentsView(
    () =>
      presented() && !plain() && treeVisible() && searchOpen() && hasQuery() ? attachments() : null,
    query,
    { injector },
  );

  const isPending = computed(() => read().loading || read().refreshing);
  const folderUnavailable = computed(
    () => plain() && list() !== null && !hasQuery() && root() !== "" && !list()?.browser,
  );
  const projectVisible = computed(
    () =>
      filter() !== "artifacts" &&
      (!plain() || filter() === "all") &&
      (directoryBrowser(root()) !== undefined ||
        list()?.browser !== undefined ||
        catalog().project.size > 0),
  );
  const hasSession = computed(() => sessionFiles().length > 0 || attachmentsVisible());

  // The field has the focus after the search opens, and what opened it after it closes.
  let restoresFocus = false;
  let wasOpen = false;
  afterRenderEffect(
    {
      write: () => {
        const isOpen = searchOpen();
        if (isOpen === wasOpen) {
          return;
        }
        wasOpen = isOpen;
        untracked(() => {
          if (isOpen) {
            elements.searchField()?.focus({ preventScroll: true });
          } else if (restoresFocus) {
            restoresFocus = false;
            const target = plain() ? elements.searchField() : elements.searchButton?.();
            target?.focus({ preventScroll: true });
          }
        });
      },
    },
    { injector },
  );
  const close = () => {
    restoresFocus = true;
    workspace().onSearchOpenChange?.(false);
  };

  const scope = computed(
    () => {
      const { sessionKey, connectionEpoch, readState } = workspace();
      return { sessionKey, connectionEpoch, readState, root: root(), query: query() };
    },
    { equal: sameScope },
  );
  createScrollRestore(
    () => {
      const top = workspace().navigation?.treeScroll;
      const target = elements.tree();
      return {
        identity: [scope(), target, searchOpen(), treeVisible(), top],
        target,
        top: top ?? 0,
      };
    },
    { injector },
  );
  createScrollRestore(
    () => {
      const top = workspace().navigation?.sessionScroll;
      const target = elements.session();
      return {
        identity: [scope(), target, searchOpen(), treeVisible(), sessionExpanded(), top],
        target,
        top: top ?? 0,
      };
    },
    { injector },
  );

  return {
    plain,
    treeVisible,
    read,
    hasContents: computed(() => !read().loading && (list() !== null || !read().refreshing)),
    retry: () => workspace().onRetry(),
    rootPath: computed(() => (plain() ? list()?.root || null : null)),
    folder: computed(() =>
      folderView() && !searchOpen()
        ? {
            path: root(),
            rootLabel: list()?.root?.split("/").findLast(Boolean) || t("chat.workspaceFiles.root"),
          }
        : null,
    ),
    filterMenu: computed(() => workspaceFilterMenu(filters(), filter(), workspace())),
    displayMenu: computed(() =>
      !plain() && !folderView() && !searchOpen() && hasSession()
        ? sessionFilesDisplayMenu(display(), (change) =>
            workspace().onSessionFilesDisplayChange?.(change),
          )
        : null,
    ),
    display,
    search: {
      open: computed(() => plain() || searchOpen()),
      query,
      results: computed(() => (!plain() && searching() ? searchResults() : null)),
      attachments: matchingAttachments,
      truncated: searchTruncated,
      empty: computed(() => {
        if (!hasQuery() || isPending() || searchTruncated()) {
          return false;
        }
        return plain()
          ? list() !== null &&
              sessionFiles().length === 0 &&
              (filter() !== "all" || catalog().project.size === 0)
          : searchResults().length === 0 && !hasTranscriptAttachments(attachments(), query());
      }),
      show: () => workspace().onSearchOpenChange?.(true),
      close,
      setQuery: (next) => workspace().onSearch(next),
      keydown(event) {
        if (untracked(plain) || event.key !== "Escape") {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (untracked(query)) {
          workspace().onSearch("");
        } else {
          close();
        }
      },
    },
    session: computed(() => {
      if (!hasSession()) {
        return null;
      }
      const filtered = plain() && searching();
      return {
        heading: filtered ? null : t("chat.workspaceFiles.desktop.sessionFiles"),
        expanded: filtered || sessionExpanded(),
        toggle: () => workspace().onSessionExpandedChange?.(!untracked(sessionExpanded)),
        entries: orderSessionFiles(sessionFiles(), sessionAttachments.entries(), display().sort),
      };
    }),
    sessionNotice: sessionAttachments.notice,
    project: computed(() => {
      if (!projectVisible()) {
        return null;
      }
      const filtered = plain() && searching();
      const expanded = filtered || rootExpanded();
      return {
        heading:
          folderView() || filtered
            ? null
            : root().split("/").at(-1) || t("chat.workspaceFiles.browser"),
        expanded,
        toggle: () => workspace().onToggleDirectory?.(untracked(root)),
        path: root(),
        rows: rootRows(),
        truncated: directoryBrowser(root())?.truncated === true,
        resultsFor: plain() ? list()?.browser?.search || null : null,
        active: presented() && treeVisible() && (plain() || !searching()) && expanded,
      };
    }),
    childrenByPath,
    parentPath: computed(() => {
      if (!plain() || searching()) {
        return null;
      }
      return (
        directoryBrowser(root())?.parentPath ??
        (folderUnavailable() ? root().slice(0, Math.max(0, root().lastIndexOf("/"))) : null)
      );
    }),
    folderUnavailable,
    noFiles: computed(
      () =>
        list() !== null &&
        !folderUnavailable() &&
        (!plain() || !searching()) &&
        !isPending() &&
        !hasSession() &&
        rootRows().length === 0 &&
        rootExpanded(),
    ),
    scrolled: (area, top) => workspace().onNavigationScroll?.(area, top),
  };
}
