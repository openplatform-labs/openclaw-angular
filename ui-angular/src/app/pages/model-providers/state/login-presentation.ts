import { computed, signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";

type LoginIdentity = {
  client: ApplicationContext["gateway"]["snapshot"]["client"];
  epoch: number;
  agentId: string | null;
};

type SavingEntry = { kind: "wizard" | "chat"; identity: LoginIdentity | undefined };

/** Progress of a sign-in or chat start, shown only for the connection and agent that began it. */
export function createLoginSavingPresentation(options: {
  getScope: () => { context: ApplicationContext; connectionEpoch: number; agentId: string | null };
  notify: () => void;
}) {
  const identity = signal<LoginIdentity | undefined>(undefined);
  const entries = signal<readonly SavingEntry[]>([]);
  let lifetime = Promise.withResolvers<void>();

  const saving = (kind: SavingEntry["kind"]) =>
    computed(() => {
      const current = identity();
      return entries().some((entry) => entry.kind === kind && entry.identity === current);
    });

  function reset(): void {
    lifetime.resolve();
    lifetime = Promise.withResolvers<void>();
    identity.set(undefined);
  }

  return {
    synchronize: (): void => {
      const scope = options.getScope();
      const next = {
        client: scope.context.gateway.snapshot.client,
        epoch: scope.connectionEpoch,
        agentId: scope.agentId,
      };
      const current = identity();
      if (
        current?.client === next.client &&
        current.epoch === next.epoch &&
        current.agentId === next.agentId
      ) {
        return;
      }
      reset();
      identity.set(next);
      options.notify();
    },
    reset,
    dispose: () => lifetime.resolve(),
    retired: () => lifetime.promise,
    wizardSaving: saving("wizard"),
    chatSaving: saving("chat"),
    async run(
      kind: SavingEntry["kind"],
      operation: Promise<void>,
      retired: Promise<void>,
      isCurrent: () => boolean,
      failed: (error: unknown) => void,
    ): Promise<void> {
      await Promise.resolve();
      const entry: SavingEntry = { kind, identity: identity() };
      try {
        if (isCurrent()) {
          entries.update((current) => [...current, entry]);
        }
        await Promise.race([operation, retired]);
      } catch (error) {
        if (isCurrent()) {
          failed(error);
        }
      } finally {
        entries.update((current) => current.filter((candidate) => candidate !== entry));
      }
    },
  };
}
