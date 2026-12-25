import { computed, inject, Injectable, signal, untracked } from "@angular/core";
import type { ProjectRecord } from "@openclaw/gateway-protocol";
import { foldSearchCase } from "@openclaw-src/shared/search-case.ts";
import { resolveEditableSnapshotConfig } from "@ui/lib/config/config-state-model.ts";
import { projectAgentRowContext } from "@ui/lib/reactive/agent-row-context.ts";
import { projectApplicationConfig } from "@ui/lib/reactive/application.ts";
import { projectCallbackOwner } from "@ui/lib/reactive/callback-owner.ts";
import { projectRuntimeConfig } from "@ui/lib/reactive/domain-capabilities.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  readConfiguredRoles,
  roleProjectAccess,
  type RoleProjectAccess,
} from "@ui/pages/projects/project-access.ts";
import { ProjectsModel } from "@ui/pages/projects/projects-model.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { sessionAgentIdentity } from "../../sessions/list/session-row-model";

export type { ProjectRecord, RoleProjectAccess };

export type ProjectGroup = {
  readonly id: "repositories" | "workspaces";
  readonly label: string;
  readonly rows: readonly ProjectRecord[];
};

/**
 * The access of every configured role. `null` when no roles are configured, `undefined` while the
 * configuration is not loaded.
 */
export type ProjectAccess = readonly RoleProjectAccess[] | null | undefined;

const searchable = (value: string) => foldSearchCase(value.normalize("NFC"));

/** The original model of the projects page, which owns every request and dialog, as signals. */
@Injectable()
export class ProjectsState {
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #owned = projectCallbackOwner(
    (notify) => new ProjectsModel(() => this.#context, notify),
    (model) => model,
  );
  readonly #model = this.#owned.owner;
  readonly #page = createGatewayPage({
    gateway: () => this.#context.gateway,
    onIdentityChange: () =>
      this.#model.update({
        records: [],
        listLoaded: false,
        listError: null,
        accessRecoveryError: null,
        selectedId: null,
      }),
    invalidateRequests: () => this.#model.invalidateRequests(),
    ensureInitialData: () => void this.#model.load(),
  });
  readonly #runtimeConfig = projectRuntimeConfig(this.#context.runtimeConfig);
  readonly #applicationConfig = projectApplicationConfig(this.#context.config);
  readonly #agents = projectAgentRowContext(this.#context);

  /** The model changes in place, and reads the permissions from the gateway. */
  #select<T>(read: (model: ProjectsModel) => T) {
    return computed(() => {
      this.#page.snapshot();
      this.#runtimeConfig.read();
      return read(this.#owned.view.read());
    });
  }

  readonly connected = this.#page.connected;
  readonly canAdmin = this.#select((model) => model.operatorAccess.canAdmin);
  readonly canClone = this.#select((model) => model.canClone);
  readonly canEditAccess = this.#select((model) => model.canEditAccess);
  readonly operation = this.#select((model) => model.operation);
  /** Register, and the menus of the rows. */
  readonly actionsDisabled = computed(() => !this.connected() || this.operation() !== null);
  readonly error = this.#select((model) => model.accessRecoveryError || model.listError);
  /** Projects stay on the page while they are read again. Another gateway or account clears them. */
  readonly phase = this.#select((model): "loading" | "failed" | "waiting" | "ready" => {
    if (model.listLoaded) return "ready";
    if (model.listError) return "failed";
    return this.connected() ? "loading" : "waiting";
  });
  readonly #records = this.#select((model) => model.displayedRecords);
  readonly #pendingAccess = this.#select((model) => model.pendingAccess);
  /** The project whose new name is being saved. */
  readonly renamingId = this.#select((model) => model.pendingRename?.projectId ?? null);
  readonly savingRole = computed(() => this.#pendingAccess()?.role ?? null);

  readonly search = signal("");
  readonly #matches = computed(() => {
    const query = searchable(this.search().trim());
    return query
      ? this.#records().filter((project) =>
          [project.displayName, project.repositoryIdentity, project.repoRoot].some(
            (value) => value && searchable(value).includes(query),
          ),
        )
      : this.#records();
  });
  readonly groups = computed((): readonly ProjectGroup[] => {
    const rows = (workspace: boolean) =>
      this.#matches().filter((project) => (project.source === "workspace") === workspace);
    return [
      {
        id: "repositories" as const,
        label: t("projectsPage.groupRepositories"),
        rows: rows(false),
      },
      { id: "workspaces" as const, label: t("projectsPage.groupWorkspaces"), rows: rows(true) },
    ].filter((group) => group.rows.length > 0);
  });
  /** Why there is no list. */
  readonly emptyMessage = computed(() => {
    const phase = this.phase();
    if (phase === "waiting") return t("projectsPage.waitingForGateway");
    if (phase !== "ready" || this.groups().length > 0) return null;
    return t(this.#records().length > 0 ? "projectsPage.noMatches" : "projectsPage.empty");
  });

  readonly selected = this.#select((model) => model.selected ?? null);
  /** Why the gateway takes no change of its configuration. The message may be empty. */
  readonly readOnlyConfig = computed(() => this.#applicationConfig.read().readOnlyConfig ?? null);
  readonly #roles = computed(() => {
    const snapshot = this.#runtimeConfig.read().state.configSnapshot;
    return snapshot ? readConfiguredRoles(resolveEditableSnapshotConfig(snapshot)) : undefined;
  });

  readonly browserOpen = this.#select((model) => model.browserOpen);

  constructor() {
    const page = this.#page;
    // What the original page gives its model.
    this.#model.gateway = {
      get gateway() {
        return page.gateway();
      },
      get snapshot() {
        return page.snapshot();
      },
      get client() {
        return page.client();
      },
      get connected() {
        return page.connected();
      },
      get epoch() {
        return page.epoch();
      },
      readEpoch: () => untracked(page.epoch),
      capture: page.capture,
      isCurrent: page.isCurrent,
      invalidate: page.invalidate,
      isRouteDataCurrent: page.isRouteDataCurrent,
    };
    void this.#context.runtimeConfig.ensureDisplayLoaded();
  }

  load(): Promise<void> {
    return this.#model.load();
  }

  select(id: string | null): void {
    this.#model.select(id);
  }

  /** Read it in a template or a computed: it follows the configuration and a change being saved. */
  accessOf(project: ProjectRecord): ProjectAccess {
    const roles = this.#roles();
    const pending = this.#pendingAccess();
    return (
      roles &&
      roles.map((role) => {
        const access = roleProjectAccess(role, project);
        return pending?.role === role.name && pending.projectId === project.id
          ? { ...access, enabled: pending.enabled }
          : access;
      })
    );
  }

  /** The agent of a workspace. */
  agentOf(project: ProjectRecord) {
    const id = project.agentId;
    if (project.source !== "workspace" || !id) {
      return null;
    }
    const context = this.#agents.read();
    const identity = context?.agentIdentity.get(id);
    return sessionAgentIdentity(
      id,
      context?.agents.state.agentsList?.agents ?? [],
      identity ? { [id]: identity } : {},
    );
  }

  rename(project: ProjectRecord): Promise<void> {
    return this.#model.rename(project);
  }

  /** Asks first. A clone can also lose its checkout. */
  remove(project: ProjectRecord): Promise<void> {
    return this.#model.remove(project);
  }

  cloneFromGitHub(): Promise<void> {
    return this.#model.cloneFromGitHub();
  }

  setRoleAccess(role: string, project: ProjectRecord, enabled: boolean): Promise<void> {
    return this.#model.setRoleAccess(role, project, enabled);
  }

  /** The folders of the gateway's computer. Changes in place, together with this read. */
  browser() {
    return this.#owned.view.read().browser;
  }

  openBrowser(): void {
    this.#model.openBrowser();
  }

  closeBrowser(): void {
    this.#model.closeBrowser();
  }

  registerFolder(path: string): Promise<void> {
    return this.#model.registerFolder(path);
  }
}
