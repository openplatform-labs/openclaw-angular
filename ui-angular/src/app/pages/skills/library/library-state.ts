import { computed, signal } from "@angular/core";
import type {
  SkillLibraryEntry,
  SkillsLibraryListResult,
  SkillsLibraryMutateParams,
  SkillsLibraryReadResult,
  SkillsLibraryReceipt,
  SkillsLibraryUploadResult,
} from "@openclaw/gateway-protocol";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { ApplicationConfigCapability } from "@ui/app/config.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { registerSkillLibraryEnglish } from "@ui/i18n/locales/en-skill-library.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { GatewayConnectionScope } from "@ui/lib/gateway-connection-lifecycle.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { observeState } from "@ui/lib/reactive/observe-state.ts";
import { assertUploadsEnabled, uploadsEnabled } from "@ui/lib/uploads.ts";
import { showConfirmDialog } from "../../../core/dialogs/ui-dialogs";
import type { SkillsGateway } from "../state/skill-library";
import {
  createLibraryDraft,
  libraryDraftChanged,
  libraryDraftUpload,
  SKILL_FILE,
  type LibraryDraft,
} from "./library-draft";
import { isSkillArchive, readSkillBundle, uploadSkillArchive } from "./library-import";

registerEnglishCatalog(registerSkillLibraryEnglish);

export type LibraryView = "workspace" | "mine" | "team" | "all";
export type LibraryAction = SkillsLibraryMutateParams["action"];

export type LibraryState = {
  list: SkillsLibraryListResult | null;
  /** Null until the first list says where new skills go. */
  view: LibraryView | null;
  loading: boolean;
  /** A skill is being read or changed. */
  busy: boolean;
  error: string | null;
  notice: string | null;
  draft: LibraryDraft | null;
  importSlug: string;
  importSource: { slug: string; version?: string } | null;
  importSelection: File[];
};

type LibraryLocal = { importOpen: boolean; newFilePath: string; query: string };

type ExpectedChange = {
  skillId: string;
  values: Partial<Pick<SkillLibraryEntry, "enabled" | "shared">>;
};
type ShownMutation = { connection: GatewayConnectionScope; expected: ExpectedChange | undefined };

const CLOSED: LibraryLocal = { importOpen: false, newFilePath: "", query: "" };

function expectedChange(skillId: string, action: LibraryAction): ExpectedChange | undefined {
  switch (action) {
    case "enable":
    case "disable":
      return { skillId, values: { enabled: action === "enable" } };
    case "share":
    case "unshare":
      return { skillId, values: { shared: action === "share" } };
    default:
      return undefined;
  }
}

function libraryError(error: unknown): string {
  const code =
    error instanceof GatewayRequestError ? asNullableRecord(error.details)?.["code"] : undefined;
  switch (code) {
    case "SKILL_LIBRARY_CONFLICT":
      return t("skillLibrary.conflict");
    case "SKILL_LIBRARY_IDENTITY_REQUIRED":
      return t("skillLibrary.signIn");
    default:
      return formatUiError(error);
  }
}

const confirmDiscard = (): Promise<boolean> =>
  showConfirmDialog({
    title: t("skillLibrary.discard"),
    message: t("skillLibrary.discardBody"),
    confirmLabel: t("skillLibrary.discardAction"),
    danger: true,
  });

/**
 * The skill library of a gateway: its list, the skill that is open in the editor, and imports.
 * `state` is changed through `edit` only. Everything that reads is tracked.
 */
export function createSkillLibrary(
  gateway: SkillsGateway,
  config: () => ApplicationConfigCapability | undefined = () => undefined,
) {
  const observation = observeState<LibraryState>({
    list: null,
    view: null,
    loading: false,
    busy: false,
    error: null,
    notice: null,
    draft: null,
    importSlug: "",
    importSource: null,
    importSelection: [],
  });
  const data = observation.state;
  const local = signal(CLOSED);
  const setLocal = (patch: Partial<LibraryLocal>) =>
    local.update((current) => ({ ...current, ...patch }));

  /** The change that runs, for the connection that started it. */
  const started = signal<ShownMutation | null>(null);
  const shown = computed(() => {
    const mutation = started();
    const connected = gateway.snapshot?.phase === "connected";
    return mutation && connected && gateway.isCurrent(mutation.connection) ? mutation : null;
  });
  const withExpected = (entry: SkillLibraryEntry): SkillLibraryEntry => {
    const expected = shown()?.expected;
    return expected?.skillId === entry.skillId ? { ...entry, ...expected.values } : entry;
  };
  const entries = computed<readonly SkillLibraryEntry[]>(
    () => observation.read().list?.entries.map(withExpected) ?? [],
  );
  const entry = computed(() => {
    const accepted = observation.read().draft?.entry;
    return accepted ? withExpected(accepted) : null;
  });

  const isDirty = () => {
    const { draft } = observation.read();
    return draft !== null && libraryDraftChanged(draft);
  };
  const canWrite = () =>
    canCallGatewayMethod(gateway.snapshot, "skills.library.save", "operator.write", {
      requireAdvertisement: false,
    });
  const canCreate = () => {
    const { list, loading } = observation.read();
    return !loading && Boolean(list?.profileId) && canWrite();
  };
  const canEdit = () => canWrite() && (observation.read().draft?.entry?.canEdit ?? true);

  const retire = () => started.set(null);

  function clearFeedback() {
    data.error = null;
    data.notice = null;
  }

  function setImportOpen(importOpen: boolean) {
    clearFeedback();
    setLocal({ importOpen });
    if (!importOpen) {
      data.importSlug = "";
      data.importSource = null;
      data.importSelection = [];
    }
  }

  async function load(snapshot = gateway.snapshot): Promise<void> {
    const connection = gateway.capture();
    if (
      !connection ||
      data.loading ||
      !canCallGatewayMethod(snapshot, "skills.library.list", "operator.read", {
        requireAdvertisement: false,
      })
    ) {
      return;
    }
    data.loading = true;
    data.error = null;
    try {
      const list = await connection.client.request<SkillsLibraryListResult>("skills.library.list", {
        scope: "all",
      });
      if (gateway.isCurrent(connection)) {
        data.list = list;
        data.view ??= list.defaultTarget === "personal" ? "mine" : "workspace";
      }
    } catch (error) {
      if (gateway.isCurrent(connection)) {
        data.error = formatUiError(error);
      }
    } finally {
      if (gateway.isCurrent(connection)) {
        data.loading = false;
      }
    }
  }

  function create() {
    if (gateway.capture() && canCreate()) {
      data.draft = createLibraryDraft();
      clearFeedback();
      setLocal({ newFilePath: "" });
    }
  }

  /** Runs one operation at a time, and reports its failure if the connection is still the same. */
  async function perform(
    work: (connection: GatewayConnectionScope) => Promise<void>,
    change?: { expected?: ExpectedChange },
  ): Promise<void> {
    if (data.busy || data.loading) {
      return;
    }
    const connection = gateway.capture();
    if (!connection) {
      data.error = t("skillLibrary.connectionChanged");
      return;
    }
    const mutation: ShownMutation | null = change
      ? { connection, expected: change.expected }
      : null;
    if (mutation) {
      started.set(mutation);
    }
    data.busy = true;
    clearFeedback();
    try {
      await work(connection);
    } catch (error) {
      if (gateway.isCurrent(connection)) {
        data.error = libraryError(error);
      }
    } finally {
      if (gateway.isCurrent(connection)) {
        data.busy = false;
      }
      started.update((latest) => (latest === mutation ? null : latest));
    }
  }

  async function recordReceipt(receipt: SkillsLibraryReceipt) {
    const saved = t(`skillLibrary.receipt.${receipt.state}`, {
      slug: receipt.entry.slug,
      target: receipt.target,
      owner: receipt.entry.ownerLabel,
    });
    data.notice = `${saved} ${receipt.nextAction}`;
    await load();
  }

  async function restoreRevision(
    connection: GatewayConnectionScope,
    draft: LibraryDraft,
    { skillId, revision }: SkillLibraryEntry,
  ) {
    const read = await connection.client.request<SkillsLibraryReadResult>("skills.library.read", {
      skillId,
      revision,
    });
    if (gateway.isCurrent(connection)) {
      draft.content = read.content;
      draft.baseContent = read.content;
      draft.files = read.files;
      draft.baseFiles = read.files;
      delete draft.removedFile;
      draft.revisions = read.revisions;
      draft.selectedFile = SKILL_FILE;
      draft.rollbackRevision = "";
    }
  }

  return {
    get state(): LibraryState {
      return observation.read();
    },
    edit: observation.edit,
    /** Changes the open skill, if there is one. */
    editDraft(this: void, change: (draft: LibraryDraft) => void): void {
      observation.edit(({ draft }) => draft && change(draft));
    },
    /** What belongs to the views: the open import, the name of a new file, the search. */
    local: local.asReadonly(),
    setLocal,
    /** The entries and the open entry, with a running change already applied. */
    entries,
    entry,
    saving: computed(() => shown() !== null),
    isDirty,
    canWrite,
    canCreate,
    canEdit,
    /** Makes a skill belong to the team. */
    canTransfer: () =>
      canCallGatewayMethod(gateway.snapshot, "skills.library.mutate", "operator.admin", {
        requireAdvertisement: false,
      }),
    uploadsEnabled: () => uploadsEnabled(config()),
    showWorkspace: () => (observation.read().view ?? "workspace") === "workspace",
    selectView(this: void, view: LibraryView): void {
      data.view = view;
    },
    setImportOpen,
    retire,
    load,
    ensureLoaded(this: void, snapshot: ApplicationGatewaySnapshot | null): void {
      if (!data.list && !data.loading && !data.error) {
        void load(snapshot);
      }
    },
    create,
    invalidateRequests(this: void): void {
      retire();
      data.loading = false;
      data.busy = false;
    },
    reset(this: void): void {
      retire();
      data.list = null;
      data.view = null;
      data.loading = false;
      data.busy = false;
      data.draft = null;
      setImportOpen(false);
      local.set(CLOSED);
    },
    /** Closes the editor or the import, after a question about unsaved changes. */
    async close(this: void): Promise<void> {
      if (data.busy || (isDirty() && !(await confirmDiscard()))) {
        return;
      }
      data.draft = null;
      setImportOpen(false);
      setLocal({ newFilePath: "" });
    },
    async open(this: void, skillId: string): Promise<void> {
      if (isDirty() && !(await confirmDiscard())) {
        return;
      }
      if (!gateway.capture()) {
        return;
      }
      await perform(async (connection) => {
        const read = await connection.client.request<SkillsLibraryReadResult>(
          "skills.library.read",
          { skillId },
        );
        if (gateway.isCurrent(connection)) {
          data.draft = createLibraryDraft(read);
        }
      });
    },
    async save(this: void): Promise<void> {
      const { draft } = data;
      if (!draft || !canEdit() || !isDirty()) {
        return;
      }
      await perform(async (connection) => {
        const { files: savedFiles, content: savedContent } = draft;
        const { files, retainFiles } = libraryDraftUpload(draft);
        if (draft.importedFiles || files.length > 0) {
          assertUploadsEnabled(config());
        }
        const receipt = await connection.client.request<SkillsLibraryReceipt>(
          "skills.library.save",
          {
            ...(draft.entry ? { skillId: draft.entry.skillId } : {}),
            expectedRevision: draft.entry?.revision ?? null,
            slug: draft.slug,
            content: savedContent,
            files,
            ...(retainFiles.length > 0 ? { retainFiles } : {}),
          },
        );
        if (!gateway.isCurrent(connection)) {
          return;
        }
        const { revision, updatedAt } = receipt.entry;
        draft.entry = receipt.entry;
        draft.baseFiles = savedFiles;
        draft.baseContent = savedContent;
        delete draft.removedFile;
        draft.importedFiles = false;
        draft.revisions = [
          { revision, createdAt: updatedAt },
          ...draft.revisions.filter((item) => item.revision !== revision),
        ];
        await recordReceipt(receipt);
      }, {});
    },
    async mutate(this: void, action: LibraryAction): Promise<void> {
      const { draft } = data;
      const target = draft?.entry;
      if (!draft || !target || !canEdit() || isDirty()) {
        return;
      }
      if (action === "remove" || action === "transfer") {
        const confirmed = await showConfirmDialog({
          title: t(`skillLibrary.confirm.${action}`, { slug: draft.slug }),
          message: t(`skillLibrary.confirmBody.${action}`),
          confirmLabel: t(`skillLibrary.${action}`),
          danger: action === "remove",
        });
        if (!confirmed || data.draft !== draft) {
          return;
        }
      }
      await perform(
        async (connection) => {
          const receipt = await connection.client.request<SkillsLibraryReceipt>(
            "skills.library.mutate",
            {
              skillId: target.skillId,
              expectedRevision: target.revision,
              action,
              ...(action === "rollback" ? { revision: draft.rollbackRevision } : {}),
            },
          );
          if (!gateway.isCurrent(connection)) {
            return;
          }
          if (action === "remove") {
            data.draft = null;
          }
          await recordReceipt(receipt);
          if (action === "rollback") {
            await restoreRevision(connection, draft, receipt.entry);
          }
          if (action !== "remove" && gateway.isCurrent(connection)) {
            draft.entry = receipt.entry;
          }
        },
        { expected: expectedChange(target.skillId, action) },
      );
    },
    /** A ZIP is saved at once. Other files, or a folder, open in the editor first. */
    async importFiles(this: void, files: File[]): Promise<void> {
      const [archive] = files;
      if (!archive || !gateway.capture()) {
        return;
      }
      const assertAllowed = () => assertUploadsEnabled(config());
      await perform(async (connection) => {
        assertAllowed();
        if (!isSkillArchive(files)) {
          const bundle = await readSkillBundle(files, assertAllowed);
          assertAllowed();
          if (gateway.isCurrent(connection)) {
            create();
            if (data.draft) {
              Object.assign(data.draft, {
                ...bundle,
                slug: data.importSlug,
                importedFiles: true,
              } satisfies Partial<LibraryDraft>);
              setImportOpen(false);
            }
          }
          return;
        }
        if (!data.list?.profileId) {
          throw new Error(t("skillLibrary.signIn"));
        }
        const receipt = await uploadSkillArchive(archive, data.importSlug, (params) => {
          assertAllowed();
          if (!gateway.isCurrent(connection)) {
            throw new Error(t("skillLibrary.connectionChanged"));
          }
          return connection.client.request<SkillsLibraryUploadResult>(
            "skills.library.upload",
            params,
          );
        });
        if (gateway.isCurrent(connection)) {
          setImportOpen(false);
          await recordReceipt(receipt);
        }
      }, {});
    },
    async importClawHub(
      this: void,
      slug: string,
      sourceSlug: string,
      version?: string,
    ): Promise<void> {
      if (!gateway.capture() || !data.list?.profileId || !canWrite()) {
        return;
      }
      await perform(async (connection) => {
        const receipt = await connection.client.request<SkillsLibraryReceipt>(
          "skills.library.import",
          { slug, source: { kind: "clawhub", slug: sourceSlug, ...(version ? { version } : {}) } },
        );
        if (gateway.isCurrent(connection)) {
          setImportOpen(false);
          await recordReceipt(receipt);
        }
      }, {});
    },
  };
}

export type SkillLibraryModel = ReturnType<typeof createSkillLibrary>;
