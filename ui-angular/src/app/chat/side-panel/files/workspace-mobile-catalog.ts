import { computed, signal, untracked, type Signal } from "@angular/core";
import { foldSearchCase } from "@openclaw-src/shared/search-case.ts";
import type { SessionWorkspaceListResult } from "@ui/api/types.ts";
import { fileKindForPath } from "@ui/components/file-kind.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { sessionWorkspaceFileKey } from "@ui/lib/sessions/workspace.ts";
import { workspaceFolderTrail } from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import type {
  SessionWorkspaceFilter,
  SessionWorkspaceMobileNavigation,
  TranscriptAttachments,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import {
  hasTranscriptAttachments,
  representedArtifactIds,
} from "@ui/pages/chat/components/chat-transcript-attachments.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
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
import { MOBILE_FILTERS, workspaceFilterChoices, type WorkspaceChoice } from "./workspace-choices";
import { createWorkspaceRead } from "./workspace-read";
import { formatWorkspaceFileSize } from "./workspace-row";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

type File = SessionWorkspaceListResult["files"][number];
type Artifact = NonNullable<SessionWorkspaceListResult["artifacts"]>[number];
type Browser = NonNullable<SessionWorkspaceListResult["browser"]>;

export type MobileWorkspaceGroupKind = keyof SessionWorkspaceMobileNavigation["expandedGroups"];

type Group =
  | { kind: "changed" | "read"; files: readonly File[] }
  | { kind: "artifacts"; artifacts: readonly Artifact[] }
  | { kind: "workspace"; entries: Browser["entries"]; truncated: boolean };

export type MobileWorkspaceStatus =
  | { readonly kind: "ready" }
  | { readonly kind: "loading" }
  | { readonly kind: "empty"; readonly heading: string; readonly description: string }
  | { readonly kind: "error" | "unavailable"; readonly message: string };

export type MobileWorkspaceInput = {
  readonly sessionKey: string;
  readonly list: SessionWorkspaceListResult | null;
  readonly transcriptAttachments: TranscriptAttachments | undefined;
  readonly browserPath: string;
  readonly browserSearch: string;
  readonly filter: SessionWorkspaceFilter;
  readonly connected: boolean | undefined;
  /** The listing of the open folder from an earlier visit. */
  readonly cachedBrowser: Browser | undefined;
};

/** The groups of the phone catalog, and what it says when there are none. */
export function projectMobileWorkspace(input: MobileWorkspaceInput): {
  groups: Group[];
  status: MobileWorkspaceStatus;
} {
  const { list, browserPath, filter, transcriptAttachments } = input;
  const search = input.browserSearch.trim();
  const needle = foldSearchCase(search).normalize("NFC");
  const matches = (...values: (string | undefined)[]) =>
    !search ||
    values.some(
      (value) => value !== undefined && foldSearchCase(value).normalize("NFC").includes(needle),
    );
  const listed = list?.browser;
  const browser = search
    ? listed?.search?.trim().toLowerCase() === search.toLowerCase()
      ? listed
      : undefined
    : listed && !listed.search && listed.path === browserPath
      ? listed
      : input.cachedBrowser;

  const groups: Group[] = [];
  if (!browserPath) {
    for (const kind of ["changed", "read"] as const) {
      if (filter !== "all" && filter !== kind) {
        continue;
      }
      const files = new Map<string, File>();
      for (const file of list?.files ?? []) {
        if (
          file.kind !== (kind === "changed" ? "modified" : "read") ||
          !matches(file.path, file.workspacePath, file.name)
        ) {
          continue;
        }
        const key =
          file.workspacePath === undefined
            ? `file:${file.path}`
            : sessionWorkspaceFileKey(input.sessionKey, list?.root, file.workspacePath);
        if (!files.has(key)) {
          files.set(key, file);
        }
      }
      if (files.size) {
        groups.push({ kind, files: [...files.values()] });
      }
    }
    // An artifact that is also an attachment of the conversation is listed once.
    const represented =
      filter === "all" ? representedArtifactIds(transcriptAttachments?.entries, search) : undefined;
    const artifacts =
      list?.artifacts?.filter(
        (artifact) => matches(artifact.title) && !represented?.has(artifact.id),
      ) ?? [];
    if (artifacts.length && (filter === "all" || filter === "artifacts")) {
      groups.push({ kind: "artifacts", artifacts });
    }
  }
  if (browser && (browserPath || filter === "all")) {
    const entries =
      browserPath && search
        ? browser.entries.filter((entry) => entry.path.startsWith(`${browserPath}/`))
        : browser.entries;
    if (entries.length || browser.truncated) {
      groups.push({ kind: "workspace", entries, truncated: browser.truncated === true });
    }
  }

  const status = (): MobileWorkspaceStatus => {
    if (input.connected === false && !list) {
      return { kind: "unavailable", message: t("chat.workspaceFiles.mobile.disconnected") };
    }
    if (!list || (!browser && listed && search)) {
      return { kind: "loading" };
    }
    if (
      groups.length ||
      (!browserPath && filter === "all" && hasTranscriptAttachments(transcriptAttachments, search))
    ) {
      return { kind: "ready" };
    }
    if (!browser && (browserPath || filter === "all")) {
      return {
        kind: "unavailable",
        message: t(
          browserPath
            ? "chat.workspaceFiles.folderUnavailable"
            : "chat.workspaceFiles.mobile.unavailable",
        ),
      };
    }
    return {
      kind: "empty",
      heading: t("chat.sidePanel.files"),
      description: t(
        search ? "chat.workspaceFiles.noSearchResults" : "chat.workspaceFiles.mobile.empty",
      ),
    };
  };
  return { groups, status: status() };
}

export type MobileWorkspaceRow = {
  readonly key: string;
  /** The full path, for assistive technology. */
  readonly label: string;
  readonly parts: { readonly stem: string; readonly extension: string };
  /** The folder of the file, when the list mixes folders. */
  readonly parent: string | null;
  /** "Missing", or the size. */
  readonly detail: string | null;
  readonly kind: "folder" | "image" | "code" | "file" | "attachment";
  open(): void;
};

export type MobileWorkspaceGroup = {
  readonly kind: MobileWorkspaceGroupKind;
  readonly label: string;
  readonly count: number;
  /** An open folder has one group without a heading. */
  readonly expanded: boolean;
  readonly rows: readonly MobileWorkspaceRow[];
  /** The list is not complete. `browseFiles` is offered during a search. */
  readonly notice: { readonly message: string; readonly offersBrowsing: boolean } | null;
  toggle(): void;
};

const GROUP_LABELS = {
  changed: "chat.workspaceFiles.changed",
  read: "chat.workspaceFiles.read",
  artifacts: "chat.workspaceFiles.desktop.sessionFiles",
  workspace: "chat.workspaceFiles.files",
} as const satisfies Record<MobileWorkspaceGroupKind, string>;

const DEFAULT_EXPANDED = { changed: true, read: false, artifacts: false, workspace: true } as const;

function parentDirectory(path: string): string | null {
  const separator = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return separator < 1 ? null : path.slice(0, separator);
}

function fileRowKind(path: string): MobileWorkspaceRow["kind"] {
  const kind = fileKindForPath(path);
  return kind === "image" ? "image" : kind === "code" || kind === "component" ? "code" : "file";
}

function nameParts(name: string, directory = false): MobileWorkspaceRow["parts"] {
  const dot = directory ? -1 : name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1
    ? { stem: name.slice(0, dot), extension: name.slice(dot) }
    : { stem: name, extension: "" };
}

function groupRows(group: Group, workspace: SessionWorkspaceProps): MobileWorkspaceRow[] {
  if (group.kind === "artifacts") {
    return group.artifacts.map((artifact) => ({
      key: artifact.id,
      label: artifact.title,
      parts: nameParts(artifact.title),
      parent: null,
      detail: null,
      kind: artifact.mimeType?.startsWith("image/") ? "image" : "attachment",
      open: () => workspace.onOpenArtifact(artifact.id),
    }));
  }
  if (group.kind !== "workspace") {
    return group.files.map((file) => ({
      key: file.path,
      label: file.path || file.name,
      parts: nameParts(file.name),
      parent: parentDirectory(file.path),
      detail: file.missing ? t("chat.workspaceFiles.missing") : null,
      kind: fileRowKind(file.path),
      open: () => workspace.onOpenFile(file.path, "session"),
    }));
  }
  return group.entries.map((entry) => {
    const directory = entry.kind === "directory";
    return {
      key: entry.path,
      label: entry.path || entry.name,
      parts: nameParts(entry.name, directory),
      parent: workspace.browserSearch ? parentDirectory(entry.path) : null,
      detail:
        workspace.browserPath && !directory ? formatWorkspaceFileSize(entry.size) || null : null,
      kind: directory ? "folder" : fileRowKind(entry.path),
      open: () =>
        directory
          ? workspace.onBrowsePath(entry.path)
          : workspace.onOpenFile(entry.path, "workspace"),
    };
  });
}

export type MobileWorkspaceFolder = {
  readonly breadcrumbs: readonly {
    readonly path: string;
    readonly label: string;
    readonly current: boolean;
    open(): void;
  }[];
  readonly backLabel: string;
  back(): void;
};

export type MobileWorkspaceElements = {
  scroll: () => HTMLElement | null | undefined;
  content: () => HTMLElement | null | undefined;
  searchField: () => HTMLInputElement | null | undefined;
  /** The row of breadcrumbs. It shows its end. */
  breadcrumbs?: () => HTMLElement | null | undefined;
};

export type MobileWorkspaceCatalog = {
  readonly status: Signal<MobileWorkspaceStatus>;
  /** For `aria-busy`. */
  readonly busy: Signal<boolean>;
  /** Offered with an error and with an unavailable folder. */
  retry(): void;
  /** Null in the root, which shows the filters instead. */
  readonly folder: Signal<MobileWorkspaceFolder | null>;
  readonly filters: Signal<readonly WorkspaceChoice<SessionWorkspaceFilter>[]>;
  readonly query: Signal<string>;
  readonly searchLabel: Signal<string>;
  setQuery(query: string): void;
  /** Leaves an incomplete search. */
  browseFiles(): void;
  readonly groups: Signal<readonly MobileWorkspaceGroup[]>;
  readonly attachments: TranscriptAttachmentsView;
  /** More content is above or below. */
  readonly fades: Signal<{ readonly top: boolean; readonly bottom: boolean }>;
  /** Call it on each scroll event. */
  scrolled(): void;
};

/** The file catalog of the phone layout. */
export function createMobileWorkspaceCatalog(
  workspace: () => SessionWorkspaceProps,
  elements: MobileWorkspaceElements,
  options?: AdapterOptions & { presented?: () => boolean },
): MobileWorkspaceCatalog {
  const injector = adapterInjector(createMobileWorkspaceCatalog, options);
  const presented = options?.presented ?? (() => true);
  const read = createWorkspaceRead(workspace, { injector });
  const input = computed(
    (): MobileWorkspaceInput => {
      const current = workspace();
      return {
        sessionKey: current.sessionKey,
        list: current.list,
        transcriptAttachments: current.transcriptAttachments,
        browserPath: current.browserPath,
        browserSearch: current.browserSearch,
        filter: current.filter,
        connected: current.connected,
        cachedBrowser: current.directories?.[current.browserPath]?.browser,
      };
    },
    { equal: sameScope },
  );
  const projection = computed(() => projectMobileWorkspace(input()));
  const status = computed((): MobileWorkspaceStatus => {
    const { loading, error } = read();
    if (error !== null) {
      return { kind: "error", message: error };
    }
    return loading ? { kind: "loading" } : projection().status;
  });
  const path = computed(() => input().browserPath);
  const query = computed(() => input().browserSearch);
  const trail = computed(() => workspaceFolderTrail(path()));

  const fades = signal({ top: false, bottom: false }, { equal: sameScope });
  const updateFades = () => {
    const scroll = untracked(elements.scroll);
    if (scroll) {
      fades.set({
        top: scroll.scrollTop > 1,
        bottom: scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop > 1,
      });
    }
  };
  createResizeObserver(
    () => [elements.scroll(), elements.content()].filter((element) => element != null),
    updateFades,
    { injector },
  );

  const destination = computed(() => JSON.stringify([input().sessionKey, path(), query()]));
  createScrollRestore(
    () => {
      const target = elements.scroll();
      return status().kind === "ready"
        ? {
            identity: [destination(), target],
            target,
            top: untracked(workspace).mobileNavigation?.scrollTop ?? 0,
          }
        : null;
    },
    { injector },
  );
  createScrollRestore(
    () => {
      const target = elements.breadcrumbs?.();
      return target ? { identity: [target, path()], target, left: "end" } : null;
    },
    { injector },
  );

  const attachments = createTranscriptAttachmentsView(
    () =>
      presented() && !path() && input().filter === "all" ? input().transcriptAttachments : null,
    query,
    { injector },
  );
  const groups = computed(() => {
    const isFolder = path() !== "";
    const expandedGroups = workspace().mobileNavigation?.expandedGroups;
    return projection().groups.map((group): MobileWorkspaceGroup => {
      const { kind } = group;
      const rows = groupRows(group, workspace());
      const isSearch = query().trim() !== "";
      return {
        kind,
        label: t(GROUP_LABELS[kind]),
        count: rows.length,
        expanded: isFolder || (expandedGroups?.[kind] ?? DEFAULT_EXPANDED[kind]),
        rows,
        notice:
          group.kind === "workspace" && group.truncated
            ? {
                message: t(
                  isSearch
                    ? "chat.workspaceFiles.searchIncomplete"
                    : "chat.workspaceFiles.truncated",
                ),
                offersBrowsing: isSearch,
              }
            : null,
        toggle: () => workspace().onToggleMobileGroup?.(kind),
      };
    });
  });

  return {
    status,
    busy: computed(() => status().kind === "loading" || read().refreshing),
    retry: () => workspace().onRetry(),
    folder: computed(() => {
      if (!path()) {
        return null;
      }
      const { folders, parent } = trail();
      return {
        backLabel: t("chat.workspaceFiles.parentFolder"),
        back: () => workspace().onBrowsePath(parent),
        breadcrumbs: [{ path: "", label: t("chat.workspaceFiles.root") }, ...folders].map(
          (crumb, index) => ({
            ...crumb,
            current: index === folders.length,
            open: () => workspace().onBrowsePath(crumb.path),
          }),
        ),
      };
    }),
    filters: computed(() => workspaceFilterChoices(MOBILE_FILTERS, input().filter, workspace())),
    query,
    searchLabel: computed(() =>
      path()
        ? t("chat.workspaceFiles.mobile.searchFolder", {
            folder: trail().folders.at(-1)?.label ?? path(),
          })
        : t("chat.workspaceFiles.search"),
    ),
    setQuery: (next) => workspace().onSearch(next),
    browseFiles() {
      workspace().onSearchOpenChange?.(false);
      elements.searchField()?.focus({ preventScroll: true });
    },
    groups: computed(() => (status().kind === "ready" ? groups() : [])),
    attachments,
    fades: fades.asReadonly(),
    scrolled() {
      updateFades();
      const scroll = elements.scroll();
      if (scroll && untracked(status).kind === "ready") {
        workspace().onMobileScroll?.(scroll.scrollTop);
      }
    },
  };
}
