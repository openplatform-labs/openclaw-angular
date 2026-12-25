import { computed } from "@angular/core";
import type { AgentFileEntry } from "@ui/api/types.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatBytes } from "@ui/lib/agents/display.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { pathDisplayName } from "@ui/lib/path-display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { hasAgentFileContent, isAgentFileDirty } from "@ui/pages/agents/files.ts";
import type { AgentsPageView } from "./agents-page-state";
import { createPageWrites } from "./page-writes";
import { createSettledRead } from "./settled-read";

registerEnglishCatalog(registerSettingsEnglish);

const WORDS_PER_MINUTE = 220;

export type AgentFilesInput = AgentsPageView["agentFiles"] &
  Pick<AgentsPageView, "presentationRetired"> & {
    data: Pick<
      ReturnType<AgentsPageView["readData"]>,
      | "agentFileActive"
      | "agentFileConflict"
      | "agentFileEditors"
      | "agentFileOutcome"
      | "agentFileRead"
      | "agentFileSaving"
      | "agentFilesList"
      | "agentFilesLoading"
    >;
    agentId: string;
    canWrite: boolean;
  };

const fileLabel = (name: string) => name.replace(/\.md$/iu, "");

function relativePath(filePath: string, workspace: string | undefined): string {
  const path = filePath.trim();
  const root = workspace?.trim();
  if (path && root) {
    if (path === root) {
      return ".";
    }
    if (path.startsWith(`${root}/`)) {
      return path.slice(root.length + 1) || ".";
    }
  }
  return path && pathDisplayName(path);
}

function draftFacts(draft: string) {
  const text = draft.trim();
  const words = text ? text.split(/\s+/u).length : 0;
  return {
    words,
    lines: draft === "" ? 0 : draft.split(/\r?\n/u).length,
    size: formatBytes(new TextEncoder().encode(draft).length),
    readingTime:
      words === 0
        ? t("agents.files.emptyDraft")
        : t("agents.files.minRead", {
            count: String(Math.max(1, Math.round(words / WORDS_PER_MINUTE))),
          }),
  };
}

/** The core files of one agent and the draft that is open. Call it in an injection context. */
export function createAgentFilesPanel(input: () => AgentFilesInput) {
  // The page changes its state in place, so the same object can have other values.
  const data = computed(() => input().data, { equal: () => false });
  const contentRead = createSettledRead(() => data().agentFileRead);
  const outcome = createSettledRead(() => data().agentFileOutcome);
  const listOutcome = createSettledRead(() => input().listRead);
  const writes = createPageWrites(() => input().presentationRetired());

  const loading = computed(
    () => data().agentFilesLoading || input().listLoading || contentRead().pending,
  );
  /** Overwriting first reads the file, so a write is longer than the save request. */
  const saving = computed(() => data().agentFileSaving || writes.pending());
  const list = computed(() => {
    const { agentFilesList } = data();
    return agentFilesList?.agentId === input().agentId ? agentFilesList : null;
  });
  const active = computed(() => data().agentFileActive);
  const conflict = computed(() => {
    const name = active();
    return name && data().agentFileConflict === name ? name : null;
  });
  const isCreatable = (file: AgentFileEntry) =>
    file.missing && file.expectedAbsent === true && file.name !== active();
  const entry = computed(() => list()?.files.find((file) => file.name === active()) ?? null);
  const editor = computed(() => {
    const name = active();
    return name ? data().agentFileEditors[name] : undefined;
  });
  const hasContent = computed(() => {
    const name = active();
    return name ? hasAgentFileContent(data(), name) : false;
  });
  const draft = computed(() => editor()?.draft ?? editor()?.content ?? "");
  const dirty = computed(() => isAgentFileDirty(editor()));
  const missing = computed(() => entry()?.missing === true && !conflict());

  const editable = computed(() => input().canWrite && hasContent());
  const canSave = computed(() => editable() && !saving() && !loading() && dirty());
  const canReset = computed(
    () =>
      input().canWrite &&
      !loading() &&
      dirty() &&
      editor() !== undefined &&
      Object.hasOwn(editor() ?? {}, "content"),
  );
  const canResolve = computed(() => conflict() !== null && !loading() && !saving());

  return {
    loading,
    saving,
    workspace: computed(() => list()?.workspace),
    /** Null until the files of this agent are known. */
    tabs: computed(
      () =>
        list()
          ?.files.filter((file) => !isCreatable(file))
          .map((file) => ({
            name: file.name,
            label: fileLabel(file.name),
            missing: file.missing && file.expectedAbsent !== true && file.name !== conflict(),
          })) ?? null,
    ),
    /** Files the agent can have but does not. */
    creatable: computed(() =>
      (list()?.files ?? [])
        .filter(isCreatable)
        .map((file) => ({ name: file.name, label: fileLabel(file.name) })),
    ),
    entry,
    conflict,
    /** The failed read or save. Beside a conflict it explains why that was not solved. */
    error: computed(() => {
      const file = outcome();
      if (file.pending) {
        return null;
      }
      const message = file.value?.error ?? (file.error && formatUiError(file.error));
      if (message || conflict()) {
        return message || t("agents.files.conflictHint");
      }
      const listed = listOutcome();
      return (
        listed.value?.error ?? (listed.error === undefined ? null : formatUiError(listed.error))
      );
    }),
    missingHint: computed(() =>
      missing()
        ? t(
            entry()?.expectedAbsent === true
              ? "agents.files.createHint"
              : "agents.files.missingHint",
          )
        : null,
    ),
    draft,
    dirty,
    hasContent,
    editable,
    canSave,
    canReset,
    canResolve,
    preview: computed(() => {
      const file = entry();
      return file && hasContent()
        ? {
            name: file.name,
            path: relativePath(file.path, list()?.workspace),
            markdown: draft(),
            ...draftFacts(draft()),
            status: t(
              missing()
                ? "agents.files.willCreateOnSave"
                : dirty() || conflict()
                  ? "agents.files.liveDraftPreview"
                  : "agents.files.savedPreview",
            ),
            updated: file.updatedAtMs
              ? t("agents.files.updated", { time: formatRelativeTimestamp(file.updatedAtMs) })
              : t(missing() ? "agents.files.notCreatedYet" : "agents.files.updatedUnknown"),
          }
        : null;
    }),
    select(name: string): void {
      if (!loading()) {
        void input().onSelectFile(name);
      }
    },
    edit(content: string): void {
      const name = active();
      if (name && editable()) {
        input().onFileDraftChange(name, content);
      }
    },
    reset(): void {
      const name = active();
      if (name && canReset()) {
        input().onFileReset(name);
      }
    },
    async save(): Promise<void> {
      const name = active();
      if (name && canSave()) {
        await writes.track(Promise.resolve(input().onFileSave(name)));
      }
    },
    /** Drops the draft for the file on disk. */
    async reload(onResolved?: () => void): Promise<void> {
      const name = conflict();
      if (name && canResolve()) {
        await input().onFileReload(name, onResolved);
      }
    },
    /** Saves the draft over the changed file. */
    async overwrite(onResolved?: () => void): Promise<void> {
      const name = conflict();
      if (name && canResolve() && input().canWrite) {
        await writes.track(Promise.resolve(input().onFileOverwrite(name, onResolved)));
      }
    },
    refresh: () => input().onLoadFiles(input().agentId),
  };
}

export type AgentFilesPanel = ReturnType<typeof createAgentFilesPanel>;
