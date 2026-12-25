import { computed, effect, signal, untracked } from "@angular/core";
import { parseDurationMs } from "@openclaw-src/cli/parse-duration.ts";
import { normalizeCloudRepo } from "@openclaw-src/config/cloud-worker-project-profiles.ts";
import type { EnvironmentsListResult } from "@openclaw/gateway-protocol";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { t } from "@ui/lib/reactive/i18n.ts";
import { readCloudWorkerProfiles } from "@ui/pages/cloud-workers/cloud-worker-config.ts";
import { isReadyPreparation } from "@ui/pages/cloud-workers/cloud-worker-environment-model.ts";
import {
  buildCloudWorkerPreparedPoolPatch,
  buildCloudWorkerRepositoryProfilePatch,
  readCloudWorkerPreparedPool,
} from "@ui/pages/cloud-workers/cloud-worker-repositories-config.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { createCloudWorkerConfig } from "./cloud-worker-config-state";

const DEFAULT_POOL_CAP = 4;

/** How many prepared cloud devices may wait. From cloud-worker-machine-pool.tsx. */
export function createCloudMachinePool(
  inventory: () => EnvironmentsListResult | null,
  options?: AdapterOptions,
) {
  const draft = signal<string | null>(null);
  const config = createCloudWorkerConfig({ ...options, reset: () => draft.set(null) });
  const value = computed(() => draft() ?? readCloudWorkerPreparedPool(config.config()));
  return {
    value,
    /** Shown while `value` is empty. */
    placeholder: computed(() => String(inventory()?.preparedPool?.maxTotal ?? DEFAULT_POOL_CAP)),
    ready: computed(() => inventory()?.environments.filter(isReadyPreparation).length ?? 0),
    editable: config.editable,
    error: config.saveError,
    edit: (next: string) => draft.set(next),
    async save(): Promise<void> {
      const maxTotal = untracked(value);
      await config.save({
        build: () => buildCloudWorkerPreparedPoolPatch(maxTotal),
        note: "cloud environments: update pool cap",
        failed: () => t("cloudWorkersPage.errors.saveFailed"),
        notStarted: () => t("cloudWorkersPage.errors.poolNotStarted"),
        success: () => {
          draft.set(null);
          return t("cloudWorkersPage.settingsSaved");
        },
      });
    },
  };
}

export type SnapshotPolicyDraft = {
  refreshAfter: string;
  retainUnused: string;
  keepPrevious: "0" | "1";
};

const POLICY_MINIMUMS = [
  ["refreshAfter", 3_600_000],
  ["retainUnused", 86_400_000],
] as const;

/** How long snapshots are kept. From cloud-worker-snapshot-policy.tsx. */
export function createSnapshotPolicy(options?: AdapterOptions) {
  const draft = signal<SnapshotPolicyDraft | null>(null);
  const config = createCloudWorkerConfig({ ...options, reset: () => draft.set(null) });
  void config.ensureLoaded();
  const configured = computed((): SnapshotPolicyDraft => {
    let value: unknown = config.config();
    for (const key of ["plugins", "entries", "crabbox", "config", "warmImages"]) {
      value = isRecord(value) ? value[key] : undefined;
    }
    const { refreshAfter, retainUnused, keepPrevious } = isRecord(value) ? value : {};
    return {
      refreshAfter: typeof refreshAfter === "string" ? refreshAfter : "24h",
      retainUnused: typeof retainUnused === "string" ? retainUnused : "14d",
      keepPrevious: keepPrevious === 1 ? "1" : "0",
    };
  });
  const values = computed(() => draft() ?? configured());
  const editable = computed(() => config.editable() && !config.loading());
  return {
    values,
    editable,
    error: config.saveError,
    notice: config.saveNotice,
    edit(patch: Partial<SnapshotPolicyDraft>): void {
      draft.set({ ...untracked(values), ...patch });
      config.update({ error: null, notice: null });
    },
    async save(): Promise<void> {
      if (!untracked(editable)) {
        return;
      }
      const { refreshAfter, retainUnused, keepPrevious } = untracked(values);
      const durations = { refreshAfter, retainUnused };
      for (const [key, minimum] of POLICY_MINIMUMS) {
        if (
          !/^[1-9][0-9]{0,7}(m|h|d)(?![\s\S])/.test(durations[key]) ||
          parseDurationMs(durations[key]) < minimum
        ) {
          config.update({ error: t(`cloudWorkersPage.snapshots.${key}Invalid`) });
          return;
        }
      }
      const warmImages = { ...durations, keepPrevious: Number(keepPrevious) };
      await config.save({
        build: () => ({
          patch: { plugins: { entries: { crabbox: { config: { warmImages } } } } },
        }),
        note: "cloud workers: update snapshot retention policy",
        failed: () => t("cloudWorkersPage.snapshots.policySaveFailed"),
        notStarted: () => t("cloudWorkersPage.errors.retentionNotStarted"),
        success: () => {
          draft.set(null);
          return t("cloudWorkersPage.snapshots.policySaved");
        },
      });
    },
  };
}

export type RepositoryMachine = {
  repository: string;
  profileId?: string;
  machineFacts: string;
};

/**
 * The default machine of the shown repository. From cloud-worker-repository-machine.tsx. Another
 * repository starts over: an open editor, its messages and its running save do not carry over.
 */
export function createRepositoryMachine(
  subject: () => RepositoryMachine | null,
  options?: AdapterOptions,
) {
  const injector = adapterInjector(createRepositoryMachine, options);
  const editing = signal(false);
  const config = createCloudWorkerConfig({ injector, reset: () => editing.set(false) });
  const profiles = computed(() => readCloudWorkerProfiles(config.config()));
  const shown = computed(() => subject()?.repository ?? null);
  /** Only a repository with a normalized remote can have a default. */
  const repository = computed(() => {
    const label = shown();
    return label !== null && normalizeCloudRepo(`https://${label}`) === label ? label : null;
  });
  const editable = computed(() => repository() !== null && config.editable());
  const close = () => {
    config.dismissRefusals();
    editing.set(false);
  };

  let previous = untracked(shown);
  effect(
    () => {
      const current = shown();
      if (current !== previous) {
        previous = current;
        untracked(config.clear);
      }
    },
    { injector },
  );

  return {
    /** What the machine is, or the id of its profile; empty when neither is known. */
    facts: computed(() => {
      const { machineFacts = "", profileId } = subject() ?? {};
      const profile = profiles().find((candidate) => candidate.id === profileId);
      return (
        machineFacts ||
        [profile?.backend, profile?.machineClass, profile?.target].filter(Boolean).join(" · ") ||
        (profileId ?? "")
      );
    }),
    profiles,
    /** Null when the repository has a default that can be changed, otherwise why not. */
    unavailable: computed(() =>
      repository() === null ? t("cloudWorkersPage.environments.identityUnavailable") : null,
    ),
    editable,
    editing: editing.asReadonly(),
    busy: config.busy,
    error: config.saveError,
    open(): void {
      if (untracked(editable)) {
        editing.set(true);
      }
    },
    close,
    async select(profileId: string): Promise<void> {
      const target = untracked(repository);
      if (target === null) {
        return;
      }
      await config.save({
        build: (base) => buildCloudWorkerRepositoryProfilePatch(base, target, profileId),
        note: `cloud environments: change machine for ${target}`,
        failed: () => t("cloudWorkersPage.errors.saveFailed"),
        notStarted: () => t("cloudWorkersPage.errors.repositoryNotStarted"),
        success: () => {
          close();
          return t("cloudWorkersPage.settingsSaved");
        },
      });
    },
  };
}
