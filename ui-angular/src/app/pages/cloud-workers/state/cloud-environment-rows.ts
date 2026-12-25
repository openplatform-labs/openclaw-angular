import type { EnvironmentSummary } from "@openclaw/gateway-protocol";
import { formatDurationHuman } from "@ui/lib/format-duration.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  environmentImage,
  preparationNeedsAttention,
  showPreparationRow,
  snapshotState,
  type CloudEnvironment,
  type SnapshotImage,
  type SnapshotPinPreview,
  type SnapshotProfile,
} from "@ui/pages/cloud-workers/cloud-worker-environment-model.ts";

export type SnapshotActionId = "pin" | "pinPrevious" | "rollback" | "delete";
export type SnapshotAction = {
  id: SnapshotActionId;
  label: string;
  disabled: boolean;
  /** Why it is disabled, when that is not just a running operation. */
  reason?: string;
};

const SETUP_PHASES = [
  "retainedGit",
  "retainedManifest",
  "inspection",
  "seedPreparation",
  "seedTransfer",
  "seedVerification",
  "seedCheckout",
  "seedManifest",
  "gitUpdate",
  "toolchainPreparation",
  "onCreate",
  "updateContent",
  "detectedInstall",
  "preparedManifest",
] as const;

/** Snapshots of a repository belong to its environment, the others to the machine images. */
export function isRepositoryImage(image: SnapshotImage): boolean {
  return Boolean(image.projectKey || image.projectLabel || image.projectRoot);
}

export function snapshotDeleteReason(image: SnapshotImage): string | null {
  return image.pinned
    ? t("cloudWorkersPage.snapshots.deletePinned")
    : image.held
      ? t("cloudWorkersPage.snapshots.deleteHeld")
      : image.capture
        ? t("cloudWorkersPage.snapshots.deleteCapturing")
        : null;
}

export function snapshotStateLabel(image: SnapshotImage): string {
  return t(`cloudWorkersPage.environments.${snapshotState(image)}`);
}

/** The menu of one snapshot: only what the gateway offers this operator. */
export function snapshotActions(
  image: SnapshotImage,
  {
    busy,
    canCall,
    pinPreview,
  }: { busy: boolean; canCall: (method: string) => boolean; pinPreview?: SnapshotPinPreview },
): SnapshotAction[] {
  const blocked = busy || Boolean(image.capture || image.retirement);
  const pinned = (previous: boolean) => {
    const checkpoint = previous ? image.previous : image;
    return pinPreview?.profileKey === image.profileKey &&
      pinPreview.previous === previous &&
      pinPreview.checkpointId === checkpoint?.checkpointId
      ? pinPreview.pinned
      : Boolean(checkpoint?.pinned);
  };
  const actions: SnapshotAction[] = [];
  if (image.checkpointId && canCall("crabbox.images.pin")) {
    const label = t(`cloudWorkersPage.snapshots.${pinned(false) ? "unpin" : "pin"}`);
    actions.push({ id: "pin", label, disabled: blocked });
  }
  if (image.previous && canCall("crabbox.images.pin")) {
    const label = t(
      `cloudWorkersPage.environments.${pinned(true) ? "unpinPrevious" : "pinPrevious"}`,
    );
    actions.push({ id: "pinPrevious", label, disabled: blocked });
  }
  if (image.previous && canCall("crabbox.images.rollback")) {
    const label = t("cloudWorkersPage.snapshots.rollback");
    actions.push({ id: "rollback", label, disabled: blocked });
  }
  if (image.checkpointId && canCall("crabbox.images.delete")) {
    const reason = snapshotDeleteReason(image) ?? undefined;
    actions.push({
      id: "delete",
      label: t("common.delete"),
      disabled: busy || Boolean(reason),
      reason,
    });
  }
  return actions;
}

export type CloudBuildRow = {
  environment: EnvironmentSummary;
  /** Set for builds without a repository. */
  label?: string;
  stateLabel: string;
  error?: string;
  /** Null while the build cannot be ended from here. */
  action: { dismiss: boolean; label: string } | null;
};

export function cloudBuildRow(
  environment: EnvironmentSummary,
  canCall: (method: string) => boolean,
  label?: string,
): CloudBuildRow {
  const { worker } = environment;
  const state =
    worker?.state === "ready" && worker.destroyRequestedAtMs !== undefined
      ? "destroying"
      : worker?.state;
  const dismiss = worker?.state === "failed";
  return {
    environment,
    label,
    stateLabel:
      worker?.state === "ready" && preparationNeedsAttention(environment)
        ? t("cloudWorkersPage.environments.attention")
        : t(`cloudWorkersPage.snapshots.buildStates.${state}`),
    error: worker?.error,
    action:
      worker?.state !== "orphaned" && canCall("environments.destroy")
        ? { dismiss, label: t(dismiss ? "cloudWorkersPage.snapshots.dismiss" : "common.cancel") }
        : null,
  };
}

export type CloudEnvironmentSheet = {
  key: string;
  label: string;
  /** The profile a rebuild uses: the repository default, or the one of its newest snapshot. */
  profileId?: string;
  defaultProfileId?: string;
  machineFacts: string;
  images: readonly SnapshotImage[];
  builds: readonly CloudBuildRow[];
  /** Show `blocked` only once the snapshots are known; until then it may be wrong. */
  rebuild: { projectRoot?: string; blocked: string | null };
  setup: {
    source?: NonNullable<SnapshotImage["recipePreparation"]>["source"];
    notes: readonly string[];
    phases: readonly { name: string; label: string; duration: string; longest: boolean }[];
  };
};

/** Everything shown about one repository. */
export function cloudEnvironmentSheet(
  environment: CloudEnvironment,
  profiles: readonly SnapshotProfile[],
  canCall: (method: string) => boolean,
): CloudEnvironmentSheet {
  const { defaultProfile } = environment;
  const image = environmentImage(environment);
  const profileId = defaultProfile ?? image?.profileId ?? environment.workers[0]?.worker?.profileId;
  const profile = profiles.find((candidate) => candidate.id === profileId);
  const setup = environment.images
    .toSorted((a, b) => (b.recipePreparationAtMs ?? 0) - (a.recipePreparationAtMs ?? 0))
    .find((candidate) => candidate.recipePreparation)?.recipePreparation;
  const phases = SETUP_PHASES.flatMap((name) => {
    const durationMs = setup?.phaseDurationsMs?.[name];
    return durationMs === undefined ? [] : [{ name, durationMs }];
  });
  const longest = Math.max(...phases.map(({ durationMs }) => durationMs));
  return {
    key: environment.key,
    label: environment.label,
    profileId,
    defaultProfileId: defaultProfile,
    machineFacts: (["backend", "machineClass", "os"] as const)
      .map((key) => (image?.profileId === profileId ? image?.[key] : undefined) ?? profile?.[key])
      .filter(Boolean)
      .join(" · "),
    images: environment.images.toSorted(
      (a, b) =>
        Number(b.profileId === defaultProfile) - Number(a.profileId === defaultProfile) ||
        (a.profileId ?? a.profileKey).localeCompare(b.profileId ?? b.profileKey) ||
        (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0),
    ),
    builds: environment.workers
      .filter(showPreparationRow)
      .map((worker) => cloudBuildRow(worker, canCall)),
    rebuild: {
      projectRoot: image?.projectRoot,
      blocked: !image?.projectRoot
        ? t("cloudWorkersPage.environments.localOnly")
        : !canCall("environments.prepare") || profile?.warmImages !== "on"
          ? t("cloudWorkersPage.snapshots.invalidProfile")
          : null,
    },
    setup: {
      source: setup?.source,
      notes: [setup?.note, setup?.ignoredPropertiesNote].filter((note) => note !== undefined),
      phases: phases.map(({ name, durationMs }) => ({
        name,
        label: t(`cloudWorkersPage.environments.phases.${name}`),
        duration: formatDurationHuman(durationMs),
        longest: durationMs === longest,
      })),
    },
  };
}
