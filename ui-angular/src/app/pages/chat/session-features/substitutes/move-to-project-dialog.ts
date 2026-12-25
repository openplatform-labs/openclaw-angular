import { computed, signal, type EnvironmentProviders } from "@angular/core";
import type {
  ProjectsMoveSessionOptionsResult,
  ProjectsMoveSessionResult,
} from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerChatMoveToProjectEnglish } from "@ui/i18n/locales/en-chat-move-to-project.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { createDialogView, type DialogViewContent } from "./dialog-view";

registerEnglishCatalog(registerChatMoveToProjectEnglish);

export type MoveToProjectRequest = {
  client: GatewayBrowserClient;
  key: string;
  agentId?: string;
  signal?: AbortSignal;
};

type MoveOptions =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string }
  /** The session cannot be moved, or there is no project to move it to. */
  | { readonly status: "unavailable"; readonly message: string }
  | { readonly status: "ready"; readonly projects: ProjectsMoveSessionOptionsResult["projects"] };

/** The state of the dialog that moves a session, with its files, to a project. */
export class MoveToProject {
  readonly #scope: { sessionKey: string; agentId?: string };
  readonly #options = signal<MoveOptions>({ status: "loading" });
  readonly #choice = signal<string | undefined>(undefined);
  readonly #moving = signal(false);
  readonly #error = signal<string | undefined>(undefined);
  #closed = false;

  readonly options = this.#options.asReadonly();
  /** The dialog cannot be dismissed meanwhile. */
  readonly moving = this.#moving.asReadonly();
  readonly error = this.#error.asReadonly();
  readonly project = computed(() => {
    const options = this.#options();
    return options.status === "ready"
      ? (options.projects.find((entry) => entry.id === this.#choice()) ?? options.projects[0])
      : undefined;
  });
  /** What happens to files that are not saved yet. */
  readonly copySummary = computed(() => {
    const count = this.project()?.checkouts[0]?.unsavedFiles;
    if (count === undefined) {
      return undefined;
    }
    return count === 0
      ? t("chat.sessionHeader.moveToProject.copySavedWork")
      : count === 1
        ? t("chat.sessionHeader.moveToProject.copyOneFile")
        : t("chat.sessionHeader.moveToProject.copyFiles", { count: String(count) });
  });

  constructor(
    readonly request: MoveToProjectRequest,
    private readonly finish: (moved: boolean) => void,
  ) {
    const { key, agentId } = request;
    this.#scope = agentId ? { sessionKey: key, agentId } : { sessionKey: key };
    void this.#load();
  }

  choose(projectId: string): void {
    if (!this.#moving()) {
      this.#choice.set(projectId);
    }
  }

  async move(): Promise<void> {
    const project = this.project();
    if (this.#moving() || !project) {
      return;
    }
    const folder = project.checkouts[0]?.path;
    this.#moving.set(true);
    this.#error.set(undefined);
    try {
      await this.request.client.request<ProjectsMoveSessionResult>("projects.moveSession", {
        ...this.#scope,
        projectId: project.id,
        ...(folder ? { checkout: folder } : {}),
      });
      this.finish(true);
      showToast({
        severity: "success",
        message: t(
          folder
            ? "chat.sessionHeader.moveToProject.movedWithWork"
            : "chat.sessionHeader.moveToProject.moved",
          { project: project.name },
        ),
      });
    } catch (error) {
      this.#error.set(formatUiError(error, t("chat.sessionHeader.moveToProject.failed")));
      this.#moving.set(false);
    }
  }

  close(): void {
    this.#closed = true;
  }

  async #load(): Promise<void> {
    let next: MoveOptions;
    try {
      const result = await this.request.client.request<ProjectsMoveSessionOptionsResult>(
        "projects.moveSessionOptions",
        this.#scope,
      );
      next =
        result.available && result.projects.length > 0
          ? { status: "ready", projects: result.projects }
          : {
              status: "unavailable",
              message: result.reason ?? t("chat.sessionHeader.moveToProject.noProjects"),
            };
    } catch (error) {
      const message = formatUiError(error, t("chat.sessionHeader.moveToProject.failed"));
      next = { status: "failed", message };
    }
    if (!this.#closed) {
      this.#options.set(next);
    }
  }
}

const dialog = createDialogView<MoveToProject>();

/** Installs the component that shows a MoveToProject, which it finds in the data of DIALOG_REF. */
export const provideMoveToProjectDialog = (content: DialogViewContent): EnvironmentProviders =>
  dialog.provide(content);

/**
 * Substitute for ui/src/pages/chat/components/move-to-project-dialog.tsx. Resolves to whether the
 * session was moved.
 */
export function showMoveToProjectDialog(request: MoveToProjectRequest): Promise<boolean> {
  let state: MoveToProject | undefined;
  return dialog.open<boolean>({
    label: t("chat.sessionHeader.moveToProject.title"),
    signal: request.signal,
    cancelValue: false,
    canCancel: () => !state?.moving(),
    createState: (finish) => (state = new MoveToProject(request, finish)),
  });
}
