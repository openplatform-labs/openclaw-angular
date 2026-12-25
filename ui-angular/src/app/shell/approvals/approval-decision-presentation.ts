import { computed, signal, untracked } from "@angular/core";

/**
 * Says that a decision is on its way, from the click until the gateway has answered or the reason
 * to wait has gone. Port of ui/src/components/approval-decision-presentation.ts.
 */
export function createApprovalDecisionPresentation() {
  const pending = signal(0);
  let lifetime = Promise.withResolvers<void>();
  return {
    deciding: computed(() => pending() > 0),
    async run(decision: unknown): Promise<void> {
      const ended = lifetime.promise;
      untracked(() => pending.update((count) => count + 1));
      try {
        await Promise.race([decision, ended]);
      } finally {
        pending.update((count) => count - 1);
      }
    },
    /** Stops waiting: the approval changed, the connection was lost, or the view is gone. */
    retire(): void {
      lifetime.resolve();
      lifetime = Promise.withResolvers<void>();
    },
  };
}
