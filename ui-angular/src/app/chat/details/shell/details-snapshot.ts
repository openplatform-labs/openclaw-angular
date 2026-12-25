import { computed, effect, untracked } from "@angular/core";
import type { DetailsSnapshotPatch } from "@ui/pages/chat/chat-details-snapshot.ts";

type Write = (patch: DetailsSnapshotPatch) => void;

/**
 * Remembers what the details show, for the next visit of the session. Writing gives the details
 * new properties, so the same facts are written only once.
 */
export function writeDetailsSnapshot(
  write: () => Write | undefined,
  read: () => DetailsSnapshotPatch | undefined,
): void {
  const receipt = computed(
    () => {
      const target = write();
      const patch = target && read();
      return patch ? { target, patch, facts: JSON.stringify(patch) } : undefined;
    },
    { equal: (a, b) => a === b || (a?.target === b?.target && a?.facts === b?.facts) },
  );
  effect(() => {
    const current = receipt();
    if (current) {
      untracked(() => current.target(current.patch));
    }
  });
}

/** Holds a request for data as long as `demand` gives the function that makes it. */
export function retainWhile(demand: () => (() => void | (() => void)) | undefined): void {
  const wanted = computed(demand);
  effect((onCleanup) => {
    const start = wanted();
    const release = start && untracked(start);
    if (release) {
      onCleanup(release);
    }
  });
}
