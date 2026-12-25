import { finishBootFrame } from "@ui/app/boot-composer.ts";
import type { prepareApplicationStartup } from "@ui/app/bootstrap-connection.ts";
import {
  subscribeBootRecordPersistence,
  subscribeWarmBootConnection,
} from "@ui/app/bootstrap-warm-boot.ts";
import type { ApplicationContext } from "@ui/app/context.ts";

export type PreparedStartup = ReturnType<typeof prepareApplicationStartup>;
export type WarmBoot = ReturnType<typeof startWarmBoot>;

/**
 * Shows the last roster and transcript of this browser before the gateway answers. It ends when the
 * gateway refuses the saved account or another connection is opened.
 */
export function startWarmBoot(
  initial: Pick<PreparedStartup, "bootRecord" | "ownsWarmBoot" | "prewarmChatSnapshot">,
  gateway: ApplicationContext["gateway"],
) {
  const { bootRecord: record, ownsWarmBoot } = initial;
  const revision = gateway.connectionRevision;
  let warm = record !== null;
  initial.prewarmChatSnapshot();
  const stopConnection = ownsWarmBoot
    ? subscribeWarmBootConnection(gateway, record, () => {
        warm = false;
        finishBootFrame();
      })
    : undefined;
  let persistence: ReturnType<typeof subscribeBootRecordPersistence> | undefined;
  const active = () => warm && gateway.connectionRevision === revision;

  return {
    record,
    get active() {
      return active();
    },
    /** Saves the live roster for the next start. */
    persist(stores: Pick<ApplicationContext, "agents" | "sessions">): void {
      if (ownsWarmBoot && !persistence) {
        persistence = subscribeBootRecordPersistence({ gateway, ...stores }, record);
      }
    },
    readSessionDefaults: () => (active() ? (persistence?.readSessionDefaults() ?? null) : null),
    readAgentIdentity: (agentId: string) => persistence?.readAgentIdentity(agentId) ?? null,
    dispose(): void {
      stopConnection?.();
      persistence?.dispose();
    },
  };
}
