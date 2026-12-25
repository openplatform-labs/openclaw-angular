import { computed, inject, signal } from "@angular/core";
import type { UserProfile } from "@openclaw/gateway-protocol";
import { GATEWAY_OWNER_PROFILE_ID } from "@openclaw/gateway-protocol/schema/user-profile-constants";
import { resolveEditableSnapshotConfig } from "@ui/lib/config/config-state-model.ts";
import { SettingsDrafts } from "@ui/lib/config/settings-drafts.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { profileDirectory } from "@ui/lib/profile-directory.ts";
import { projectRuntimeConfig } from "@ui/lib/reactive/domain-capabilities.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import {
  profilesByRole,
  readRoleCatalog,
  type RoleDefinition,
  type RolePatch,
  type RolePatchError,
} from "@ui/pages/roles/role-catalog.ts";
import { RolesWriter } from "@ui/pages/roles/roles-writer.ts";
import {
  createGatewayPage,
  type GatewayConnectionScope,
} from "../../../core/adapters/gateway-page";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

export type RoleProfile = UserProfile;

/** What the roles page and its dialogs read and do. Every read is tracked. */
export interface RolesState {
  /** The last write: whether it runs, and what came of it. */
  state(): {
    readonly busy: boolean;
    readonly error: string | null;
    readonly notice: string | null;
  };
  busy(): boolean;
  canAdmin(): boolean;
  editable(): boolean;
  loading(): boolean;
  loadError(): string | null;
  catalog(): ReturnType<typeof readRoleCatalog>;
  drafts(): SettingsDrafts<RoleDefinition>;
  profiles(): readonly RoleProfile[];
  /** By the role that applies to them. */
  people(): ReadonlyMap<string, readonly RoleProfile[]>;
  peopleLoaded(): boolean;
  peopleError(): string | null;
  reloadPeople(): Promise<void>;
  selfProfileId(): string | null;
  clearMessages(): void;
  /** Continues after the own role change has ended this connection. */
  resumeAfterReconnect(task: () => void): void;
  cancelResume(): void;
  reload(): Promise<unknown>;
  patch(
    build: (base: Readonly<Record<string, unknown>>) => RolePatch | RolePatchError,
    note: string,
    success: string,
  ): Promise<boolean>;
  assign(selected: readonly RoleProfile[], role: string): Promise<boolean>;
}

/**
 * The roles of the Gateway and the people who have them, `useRoles` of ui/src/pages/roles. Call it in
 * an injection context.
 */
export function createRoles(): RolesState {
  const context = inject(APPLICATION_CONTEXT);
  const runtime = projectRuntimeConfig(context.runtimeConfig);
  const directorySource = profileDirectory(context.gateway);
  const directory = projectOwner(directorySource, (owner) => owner);
  const revision = signal(0);
  const publish = () => revision.update((value) => value + 1);
  const writer = new RolesWriter(publish);

  /** The drafts and the running save of one connection. Both end with it. */
  const present = () => {
    const { promise: retired, resolve: retire } = Promise.withResolvers<void>();
    return {
      retired,
      retire,
      saving: signal(false),
      drafts: new SettingsDrafts<RoleDefinition>(publish),
    };
  };
  const presentation = signal(present());
  const retirePresentation = () =>
    presentation.update((current) => {
      current.retire();
      return present();
    });
  const resetWriter = () => writer.update({ busy: false, error: null, notice: null });

  let resume: { scope: GatewayConnectionScope | null; task: () => void } | null = null;
  const gateway = createGatewayPage({
    onIdentityChange: resetWriter,
    onSnapshot: ({ snapshot }) => {
      if (snapshot.phase !== "connected") return;
      if (!canCallGatewayMethod(snapshot, "config.patch", "operator.admin")) {
        retirePresentation();
        resume = null;
        return;
      }
      if (resume && !(resume.scope && gateway.isCurrent(resume.scope))) {
        const { task } = resume;
        resume = null;
        queueMicrotask(task);
      }
    },
    invalidateRequests: () => {
      retirePresentation();
      resetWriter();
    },
  });

  const state = () => {
    revision();
    return writer.state;
  };
  const busy = () => presentation().saving() || state().busy;
  const canAdmin = computed(() =>
    canCallGatewayMethod(gateway.snapshot(), "config.patch", "operator.admin"),
  );
  const catalog = computed(() =>
    readRoleCatalog(resolveEditableSnapshotConfig(runtime.read().state.configSnapshot)),
  );
  const profiles = computed<readonly RoleProfile[]>(
    () =>
      directory
        .read()
        .result?.profiles.filter(
          (profile) => !profile.mergedInto && profile.id !== GATEWAY_OWNER_PROFILE_ID,
        ) ?? [],
  );
  const people = computed(() => profilesByRole(profiles()));

  async function run(task: (isCurrent: () => boolean) => Promise<boolean>): Promise<boolean> {
    const scope = gateway.capture();
    if (!scope || !canAdmin() || busy()) return false;
    const current = presentation();
    current.saving.set(true);
    try {
      return await Promise.race([
        task(() => gateway.isCurrent(scope)),
        current.retired.then(() => false),
      ]);
    } finally {
      current.saving.set(false);
    }
  }

  return {
    // A new object for every change, because the writer changes its own.
    state: computed(() => ({ ...state() })),
    busy,
    canAdmin,
    editable: () => {
      const { configSnapshot, configSaving } = runtime.read().state;
      return canAdmin() && Boolean(configSnapshot?.hash) && !configSaving && !busy();
    },
    loading: () => {
      const { configSnapshot, configLoading } = runtime.read().state;
      return !configSnapshot && configLoading;
    },
    loadError: () => {
      const { configSnapshot, lastError } = runtime.read().state;
      return configSnapshot ? null : (lastError ?? null);
    },
    catalog,
    drafts: () => {
      revision();
      return presentation().drafts;
    },
    profiles,
    people,
    peopleLoaded: () => Boolean(directory.read().result),
    peopleError: () => {
      const { result, error } = directory.read();
      return !result && error ? formatUiError(error) : null;
    },
    reloadPeople: () => directorySource.load(true),
    selfProfileId: () => {
      const id = gateway.snapshot()?.selfUser?.id;
      const row = directory.read().result?.profiles.find((profile) => profile.id === id);
      return row?.mergedInto ?? id ?? null;
    },
    clearMessages: () => writer.update({ error: null, notice: null }),
    resumeAfterReconnect: (task) => {
      resume = { scope: gateway.capture(), task };
    },
    cancelResume: () => {
      resume = null;
    },
    reload: () => context.runtimeConfig.refresh(),
    patch: (build, note, success) =>
      run(async (isCurrent) => {
        const ok = await writer.patch(context.runtimeConfig, isCurrent, {
          build,
          note,
          success,
          canDispatch: () =>
            isCurrent() &&
            canCallGatewayMethod(gateway.snapshot(), "config.patch", "operator.admin"),
        });
        if (ok) {
          await directorySource.load(true);
        } else if (isCurrent()) {
          await context.runtimeConfig.refresh({ background: true });
        }
        return ok;
      }),
    assign: async (selected, role) => {
      const client = gateway.client();
      if (!client) return false;
      return run(async (isCurrent) => {
        const ok = await writer.assign(client, isCurrent, selected, role);
        await directorySource.load(true);
        return ok;
      });
    },
  };
}
