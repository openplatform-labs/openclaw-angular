import { computed, type Signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { WorkspaceCatalogRow } from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { pendingSignal } from "./workspace-read";

export type DirectoryBranch = {
  readonly path: Signal<string>;
  readonly expanded: Signal<boolean>;
  /** The tree is on screen, so opening the folder may be animated. */
  readonly active: Signal<boolean>;
  /** The state of a folder that has no rows yet. Null once it is read. */
  readonly status: Signal<{ readonly kind: "loading" | "failed"; readonly message: string } | null>;
  readonly truncated: Signal<boolean>;
  toggle(): void;
};

/** One folder of the tree. In the plain catalog a folder has no branch: `openFolder` opens it. */
export function createDirectoryBranch(
  row: () => WorkspaceCatalogRow,
  workspace: () => SessionWorkspaceProps,
  options?: AdapterOptions,
): DirectoryBranch {
  const injector = adapterInjector(createDirectoryBranch, options);
  const path = computed(() => folderPath(row()));
  const read = pendingSignal(() => workspace().directories?.[path()]?.readResult, { injector });
  const browser = computed(() => {
    const { directories, list } = workspace();
    const listed = list?.browser;
    return (
      directories?.[path()]?.browser ??
      (!listed?.search && listed?.path === path() ? listed : undefined)
    );
  });
  return {
    path,
    expanded: computed(() => workspace().navigation?.expandedPaths.includes(path()) ?? false),
    active: computed(() => {
      const { navigation } = workspace();
      return navigation?.treeVisible !== false && !navigation?.searchOpen;
    }),
    status: computed(() => {
      if (browser()) {
        return null;
      }
      const { pending, failure } = read();
      const error = workspace().directories?.[path()]?.error;
      if (pending) {
        return { kind: "loading", message: t("chat.workspaceFiles.loading") };
      }
      if (error != null) {
        return {
          kind: "failed",
          message: formatUiError(new Error(error || t("chat.workspaceFiles.folderUnavailable"))),
        };
      }
      return failure === undefined ? null : { kind: "failed", message: formatUiError(failure) };
    }),
    truncated: computed(() => browser()?.truncated === true),
    toggle: () => workspace().onToggleDirectory?.(folderPath(row())),
  };
}

const folderPath = (row: WorkspaceCatalogRow): string => row.workspacePath ?? row.path;

/** Whether a row is a folder that opens in place. */
export const opensInPlace = (row: WorkspaceCatalogRow, workspace: SessionWorkspaceProps): boolean =>
  row.directory && workspace.presentation !== undefined;

/** Shows the folder instead of its parent. */
export function openFolder(row: WorkspaceCatalogRow, workspace: SessionWorkspaceProps): void {
  workspace.onBrowsePath(folderPath(row));
}
