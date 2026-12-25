import { computed, signal, untracked } from "@angular/core";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { chatBranchConversationIdentity } from "@ui/pages/chat/chat-history-branches.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { PaneCore, PaneRegionView } from "../../../chat/contracts";
import { storeSignal } from "../../../core/state/store-signal";

/** What every part of the panels reads from the pane. */
export function createPanelScope(core: PaneCore) {
  const { context, host, inputs } = core;
  const published = storeSignal(context.gateway, () => context.gateway.snapshot);
  const refreshed = signal(0);
  const region = signal<PaneRegionView | null>(null);

  /** The live events may report a new connection before this store subscription does. */
  const gateway = computed(
    () => {
      published();
      refreshed();
      return context.gateway.snapshot;
    },
    { equal: () => false },
  );

  /** Tells apart accounts, conversations and their branches. */
  const conversationKey = (sessionKey?: string): string => {
    gateway();
    return JSON.stringify([
      gatewayPresentationScope(context.gateway).key,
      chatBranchConversationIdentity(host, sessionKey),
    ]);
  };
  const catalog = computed(() => parseCatalogSessionKey(host.sessionKey) !== null);

  return {
    core,
    context,
    host,
    inputs,
    gateway,
    refreshGateway: () => refreshed.update((value) => value + 1),
    region,
    conversationKey,
    /** `conversationKey` of the session that is shown. */
    conversation: computed(() => conversationKey()),
    catalog,
    selectedRow: computed(() => selectedChatSessionRow(host)),
    sessionPresentation: computed(() =>
      catalog() ? undefined : core.mergedChrome() ? ("mobile" as const) : ("desktop" as const),
    ),
    usesMobileHost: computed(
      () => core.mergedChrome() && !inputs.compact() && !inputs.subagentReader() && !catalog(),
    ),
    /** Runs `work` after the next render, unless the pane shows another session by then. */
    afterRender(work: () => void): void {
      const sessionKey = untracked(() => host.sessionKey);
      void core.awaitDomCommit().then((committed) => {
        if (committed && host.sessionKey === sessionKey) {
          work();
        }
      });
    },
  };
}

export type PanelScope = ReturnType<typeof createPanelScope>;
