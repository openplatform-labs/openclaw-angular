import { computed, type Signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { uiSessionEventMatches } from "@ui/lib/sessions/session-key.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import { storeSignal } from "../../../core/state/store-signal";

/** What the factories of this folder read in a computed. Handlers read `core` directly. */
export type PaneSources = {
  readonly gateway: Signal<ApplicationGatewaySnapshot>;
  readonly config: Signal<ApplicationContext["config"]["current"]>;
  readonly row: Signal<GatewaySessionRow | undefined>;
};

/** Needs an injection context. */
export function createPaneSources(core: PaneCore): PaneSources {
  const { config, gateway, sessions } = core.context;
  const snapshot = storeSignal(gateway, () => gateway.snapshot, { equal: Object.is });
  const published = storeSignal(sessions, () => undefined);
  return {
    gateway: snapshot,
    config: storeSignal(config, () => config.current),
    // A row may change in place, so each publication counts.
    row: computed(
      () => {
        published();
        return selectedChatSessionRow(core.host);
      },
      { equal: () => false },
    ),
  };
}

/** The conversation that a gateway event is compared with. */
export function sessionEventHost(core: PaneCore): Parameters<typeof uiSessionEventMatches>[0] {
  return {
    agentsList: core.context.agents.state.agentsList,
    hello: core.context.gateway.snapshot.hello,
    sessionKey: core.host.sessionKey,
  };
}

/** The physical session behind the conversation, also before its row is known. */
export const currentSessionId = (core: PaneCore) =>
  selectedChatSessionRow(core.host)?.sessionId ?? core.host.currentSessionId;
