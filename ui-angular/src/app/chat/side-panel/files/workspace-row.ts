import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { formatByteSize } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isSessionWorkspaceFileSelected } from "@ui/lib/sessions/workspace.ts";
import {
  splitWorkspaceFilename,
  type WorkspaceCatalogFile,
} from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import type { AdapterOptions } from "../../../core/adapters/owner-context";
import { createFileDownload, type FileDownload } from "../../media/previews";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

export function formatWorkspaceFileSize(size: number | undefined): string {
  return typeof size !== "number" || !Number.isFinite(size) || size < 0
    ? ""
    : formatByteSize(size, {
        style: "legacy-binary",
        maxUnit: "mega",
        separator: " ",
        fractionDigits: (value, unit) =>
          unit === "byte" ? null : Math.round(value * 10) % 10 ? 1 : 0,
      });
}

export type WorkspaceRow = {
  readonly name: string;
  /** The stem may be cut when space is short. The extension stays visible. */
  readonly parts: { readonly stem: string; readonly extension: string };
  /** The full path, for assistive technology. */
  readonly label: string;
  readonly mimeType: string | undefined;
  readonly directory: boolean;
  readonly selected: boolean;
  /** What the agent did with the file. */
  readonly activity: { readonly label: string; readonly changed: boolean } | null;
  /** Shown below the name, in search results and in the plain catalog. */
  readonly location: string | null;
  /** Type and size. Only in the plain catalog, which also shows the buttons of the file. */
  readonly details: string | null;
  readonly missing: boolean;
  readonly hasActions: boolean;
};

/** The catalog without a presentation is the plain one, for sessions of other agents. */
const isPlain = (workspace: SessionWorkspaceProps): boolean => workspace.presentation === undefined;

export function isWorkspaceRowSelected(
  file: WorkspaceCatalogFile,
  workspace: SessionWorkspaceProps,
): boolean {
  return file.artifactId ||
    (!isPlain(workspace) && file.origin === "session" && file.workspacePath === undefined)
    ? workspace.activeId === file.key
    : isSessionWorkspaceFileSelected(
        workspace.activeId,
        workspace.sessionKey,
        workspace.list?.root,
        file.path,
        file.workspacePath,
      );
}

export function describeWorkspaceRow(
  file: WorkspaceCatalogFile,
  workspace: SessionWorkspaceProps,
  state: { directory?: boolean; searching?: boolean } = {},
): WorkspaceRow {
  const directory = state.directory === true;
  const plain = isPlain(workspace);
  return {
    name: file.name,
    parts: splitWorkspaceFilename(file.name),
    label: file.path,
    mimeType: file.mimeType,
    directory,
    selected: isWorkspaceRowSelected(file, workspace),
    activity:
      directory || !file.activity
        ? null
        : {
            label: t(
              file.activity === "read" ? "chat.workspaceFiles.read" : "chat.workspaceFiles.changed",
            ),
            changed: file.activity !== "read",
          },
    location:
      state.searching || plain
        ? file.artifactId
          ? t("chat.workspaceFiles.desktop.sessionFiles")
          : (file.workspacePath ?? file.path)
        : null,
    details: plain
      ? [file.artifactId ? file.mimeType : undefined, formatWorkspaceFileSize(file.size)]
          .filter(Boolean)
          .join(" / ")
      : null,
    missing: plain && file.missing === true,
    hasActions: plain && !directory,
  };
}

/** Opens a file. On the desktop a click opens a preview tab and a double click keeps the tab. */
export function openWorkspaceRow(
  file: WorkspaceCatalogFile,
  workspace: SessionWorkspaceProps,
  disposition: "preview" | "pinned" | undefined = workspace.presentation === "desktop"
    ? "preview"
    : undefined,
): void {
  if (file.artifactId) {
    workspace.onOpenArtifact(file.artifactId, disposition);
  } else {
    workspace.onOpenFile(file.path, file.origin, disposition);
  }
}

/** Whether the row offers a download. A missing file shows a disabled button. */
export const canDownloadWorkspaceRow = (
  file: WorkspaceCatalogFile,
  workspace: SessionWorkspaceProps,
): boolean => isPlain(workspace) && !file.artifactId && workspace.onDownloadFile !== undefined;

/**
 * The download of one row. `onStart` keeps the row alive while the list scrolls. A download ends
 * when its row is removed or when the session or connection changes.
 */
export function createWorkspaceRowDownload(
  file: () => WorkspaceCatalogFile,
  workspace: () => SessionWorkspaceProps,
  options?: AdapterOptions & { onStart?: () => () => void },
): FileDownload {
  return createFileDownload(
    {
      scopeKey: () => {
        const { sessionKey, connectionEpoch } = workspace();
        return JSON.stringify([sessionKey, file().origin, file().path, connectionEpoch]);
      },
      download: async (signal) =>
        (await workspace().onDownloadFile?.(file().path, file().origin, signal)) ?? null,
      disabled: () => file().missing === true || !canDownloadWorkspaceRow(file(), workspace()),
      onStart: options?.onStart,
    },
    options,
  );
}
