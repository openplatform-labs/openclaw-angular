import { computed, effect, untracked } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  channelSnapshotHasActiveChannel,
  createChannelCapability,
} from "@ui/lib/channels/index.ts";
import type { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { storeSignal } from "../../../core/state/store-signal";

/**
 * After the first model, whether the operator still has to connect a messaging app. Call it in an
 * injection context.
 */
export function createChannelOnboarding(options: {
  context: Pick<ApplicationContext, "acquireChannels" | "gateway">;
  store: () => CustodianSessionStore;
  onboarding: () => boolean;
}) {
  const { context, onboarding } = options;
  const capability = context.acquireChannels(createChannelCapability);
  const channels = storeSignal(capability, () => capability.state);
  const store = ownerSignal(options.store, {
    read: (source) => source,
    subscribe: (source, notify) => source.subscribe(notify),
  });
  const wanted = computed(() => onboarding() && !store().channelOnboardingNudgeClosed);

  effect(() => {
    const { connected, channelsSnapshot, channelsLoading, channelsError } = channels();
    if (wanted() && connected && !channelsSnapshot && !channelsLoading && !channelsError) {
      untracked(() => void capability.refresh(false));
    }
  });
  createGatewayPage({
    gateway: () => context.gateway,
    onSnapshot: ({ initial, becameConnected }) => {
      if (!initial && becameConnected && untracked(wanted)) {
        void capability.refresh(false);
      }
    },
  });

  return {
    nudge: computed(() => {
      const { connected, channelsSnapshot, channelsLoading, channelsError } = channels();
      if (!wanted() || !connected) {
        return null;
      }
      if (channelsError) {
        return { error: true, retrying: channelsLoading };
      }
      // An incomplete answer cannot say that no app is connected.
      return !channelsLoading &&
        channelsSnapshot !== null &&
        channelsSnapshot.partial !== true &&
        !channelSnapshotHasActiveChannel(channelsSnapshot)
        ? { error: false, retrying: false }
        : null;
    }),
    /** Opens the page with the apps, or asks the gateway again. */
    act(): void {
      if (channels().channelsError) {
        void capability.refresh(false);
      } else {
        void options.store().openChannelsFromOnboarding();
      }
    },
    dismiss: () => options.store().dismissChannelOnboardingNudge(),
  };
}
