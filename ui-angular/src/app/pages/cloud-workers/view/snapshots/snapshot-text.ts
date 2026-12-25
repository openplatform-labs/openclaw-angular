import { formatRelativeTimestamp } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SnapshotImage } from "@ui/pages/cloud-workers/cloud-worker-environment-model.ts";
import { snapshotStateLabel } from "../../state/cloud-environment-rows";

/** What a snapshot is called where more than one is shown. */
export function snapshotName(image: SnapshotImage): string {
  return image.profileId ?? image.profileKey;
}

/** The short facts of a snapshot, in the order in which they are read. */
export function snapshotFacts(image: SnapshotImage) {
  const { baseCommit, createdAtMs, lastDemandAtMs } = image;
  return {
    state: snapshotStateLabel(image),
    commit: baseCommit?.slice(0, 8),
    built: createdAtMs
      ? t("cloudWorkersPage.environments.built", { age: formatRelativeTimestamp(createdAtMs) })
      : undefined,
    lastUsed: lastDemandAtMs
      ? t("cloudWorkersPage.snapshots.lastUsed", { age: formatRelativeTimestamp(lastDemandAtMs) })
      : undefined,
  };
}
