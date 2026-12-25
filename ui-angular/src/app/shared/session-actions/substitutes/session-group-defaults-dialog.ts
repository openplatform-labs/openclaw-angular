import { computed, signal, type EnvironmentProviders } from "@angular/core";
import { readMissingScopeError } from "@openclaw/gateway-client/browser";
import type { FsListDirResult, WorktreeRepositoryStatus } from "@openclaw/gateway-protocol";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { pathDisplayName } from "@ui/lib/path-display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { PlaceBrowserState } from "@ui/pages/new-session/place-browser-state.ts";
import {
  createDialogView,
  type DialogViewContent,
} from "../../../pages/chat/session-features/substitutes/dialog-view";

registerEnglishCatalog(registerSessionOrganizationEnglish);
registerEnglishCatalog(registerNewSessionSetupEnglish);

type Defaults = { cwd: string; worktree: boolean };

export type SessionGroupDefaultsOptions = {
  group: string;
  signal?: AbortSignal;
  defaults: Defaults;
  listDirectory: (path?: string) => Promise<FsListDirResult>;
  inspectRepository: (path?: string) => Promise<WorktreeRepositoryStatus>;
  /** Resolves to the reason why the defaults were not saved. */
  submit: (defaults: Defaults) => Promise<string | null>;
};

/** "restricted" is a check that this user may not make. */
export type GroupRepositoryStatus = WorktreeRepositoryStatus | "checking" | "restricted";

export type GroupEnvironment = {
  readonly value: "local" | "worktree";
  readonly label: string;
  readonly description: string;
  readonly icon: "monitor" | "gitBranch";
};

const localEnvironment = (): GroupEnvironment => ({
  value: "local",
  label: t("sessionsView.groupDefaultsLocal"),
  description: t("newSession.checkoutCurrentNote"),
  icon: "monitor",
});
const worktreeEnvironment = (): GroupEnvironment => ({
  value: "worktree",
  label: t("sessionsView.groupDefaultsWorktree"),
  description: t("sessionsView.groupDefaultsWorktreeHint"),
  icon: "gitBranch",
});

/** The state of the dialog for the folder and the environment of new sessions in a group. */
export class SessionGroupDefaults {
  readonly group: string;
  readonly #cwd = signal("");
  readonly #worktree = signal(false);
  readonly #repository = signal<GroupRepositoryStatus>("checking");
  readonly #saving = signal(false);
  readonly #error = signal<string | null>(null);
  readonly #browsing = signal(false);
  readonly #browserRevision = signal(0);
  readonly #browserError = signal<string | null>(null);
  readonly #browser: PlaceBrowserState;
  #listing: Promise<string | null> | null = null;
  #inspection = 0;
  #closed = false;

  readonly title = computed(() => t("sessionsView.groupDefaultsTitle", { group: this.group }));
  /** Empty means the workspace of the selected agent. */
  readonly folder = computed(() => this.#cwd().trim());
  readonly folderLabel = computed(() =>
    this.folder()
      ? pathDisplayName(this.folder())
      : t("sessionsView.groupDefaultsCwdPlaceholder"),
  );
  readonly folderDetail = computed(
    () => this.folder() || t("sessionsView.groupDefaultsCwdHint"),
  );
  readonly repository = this.#repository.asReadonly();
  readonly saving = this.#saving.asReadonly();
  /** Why the last attempt to save failed. */
  readonly error = this.#error.asReadonly();
  /** The folder picker shows the folders of the gateway instead of its first page. */
  readonly browsing = this.#browsing.asReadonly();
  /** The same object with a new state each time, so read its fields and view() again. */
  readonly browser = computed(
    () => {
      this.#browserRevision();
      return this.#browser;
    },
    { equal: () => false },
  );

  /** Why the folder shown in `browser` could not be listed. */
  readonly browserError = this.#browserError.asReadonly();

  readonly environments = computed((): readonly GroupEnvironment[] => [
    localEnvironment(),
    worktreeEnvironment(),
  ]);
  /** The choice between the environments is only there for a Git folder. */
  readonly canChooseEnvironment = computed(() => this.#repository() === "git");
  /** What is shown for the environment: the choice, or what a folder without a choice gets. */
  readonly environment = computed((): GroupEnvironment => {
    switch (this.#repository()) {
      case "git":
        return this.#worktree() ? worktreeEnvironment() : localEnvironment();
      case "checking":
        return { ...worktreeEnvironment(), label: t("newSession.checkingGit"), description: "" };
      case "restricted":
        return { ...localEnvironment(), description: t("sessionsView.groupDefaultsRequiresAdmin") };
      case "unavailable":
        return { ...localEnvironment(), description: t("newSession.gitCheckUnavailable") };
      default:
        return localEnvironment();
    }
  });
  readonly canRetry = computed(
    () => this.#repository() === "unavailable" || this.#repository() === "restricted",
  );
  readonly canSave = computed(
    () =>
      !this.#saving() && (this.#repository() === "git" || this.#repository() === "not_git"),
  );

  constructor(
    private readonly options: SessionGroupDefaultsOptions,
    private readonly finish: () => void,
  ) {
    this.group = options.group;
    this.#cwd.set(options.defaults.cwd);
    this.#worktree.set(options.defaults.worktree);
    this.#browser = new PlaceBrowserState(options.listDirectory, () => this.#browserChanged());
    void this.inspect();
  }

  showBrowser(): void {
    this.#browsing.set(true);
    void this.#browser.navigate(this.#cwd() || undefined, "initial");
  }

  /** Back to the first page of the folder picker. Also call it when the picker closes. */
  leaveBrowser(): void {
    this.#browser.reset();
    this.#browserChanged();
    this.#browsing.set(false);
  }

  /** An empty path is the workspace of the agent. */
  applyFolder(path: string): void {
    if (this.#saving()) {
      return;
    }
    const folder = path.trim();
    if (folder !== this.folder()) {
      this.#worktree.set(false);
    }
    this.#cwd.set(folder);
    this.leaveBrowser();
    void this.inspect();
  }

  chooseEnvironment(value: GroupEnvironment["value"]): void {
    if (this.#saving() || !this.canChooseEnvironment()) {
      return;
    }
    this.#worktree.set(value === "worktree");
    this.#error.set(null);
  }

  /** Asks the gateway whether the folder is a Git repository. */
  async inspect(): Promise<void> {
    const request = (this.#inspection += 1);
    this.#repository.set("checking");
    this.#error.set(null);
    let status: GroupRepositoryStatus;
    try {
      status = await this.options.inspectRepository(this.folder() || undefined);
    } catch (error) {
      status = readMissingScopeError(error) ? "restricted" : "unavailable";
    }
    if (request === this.#inspection && !this.#closed) {
      this.#repository.set(status);
    }
  }

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.#saving.set(true);
    this.#error.set(null);
    try {
      const reason = await this.options.submit({
        cwd: this.folder(),
        worktree: this.canChooseEnvironment() && this.#worktree(),
      });
      if (this.#closed) {
        return;
      }
      if (reason) {
        this.#error.set(reason);
      } else {
        this.finish();
      }
    } catch (error) {
      if (!this.#closed) {
        this.#error.set(formatUiError(error));
      }
    } finally {
      this.#saving.set(false);
    }
  }

  cancel(): void {
    if (!this.#saving()) {
      this.finish();
    }
  }

  #browserChanged(): void {
    this.#browserRevision.update((value) => value + 1);
    const listing = this.#browser.readCompletion;
    if (listing === this.#listing) {
      return;
    }
    this.#listing = listing;
    this.#browserError.set(null);
    void listing?.then((error) => {
      if (listing === this.#listing) {
        this.#browserError.set(error);
      }
    });
  }

  close(): void {
    this.#closed = true;
    this.#inspection += 1;
    this.#browser.reset();
  }
}

const dialog = createDialogView<SessionGroupDefaults>();

/** Installs the component that shows a SessionGroupDefaults, found in the data of DIALOG_REF. */
export const provideSessionGroupDefaultsDialog = (
  content: DialogViewContent,
): EnvironmentProviders => dialog.provide(content);

/** Substitute for ui/src/components/session-group-defaults-dialog.tsx. */
export function showSessionGroupDefaultsDialog(
  options: SessionGroupDefaultsOptions,
): Promise<void> {
  let state: SessionGroupDefaults | undefined;
  return dialog.open<void>({
    label: t("sessionsView.groupDefaultsTitle", { group: options.group }),
    signal: options.signal,
    cancelValue: undefined,
    canCancel: () => !state?.saving(),
    createState: (finish) =>
      (state = new SessionGroupDefaults(options, () => finish(undefined))),
  });
}
