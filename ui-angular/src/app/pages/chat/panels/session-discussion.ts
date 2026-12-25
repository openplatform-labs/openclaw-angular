import { computed, DestroyRef, inject, signal, untracked } from "@angular/core";
import type { SessionDiscussionInfo } from "@openclaw/gateway-protocol";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createChatPaneDiscussionState } from "@ui/pages/chat/chat-pane-discussion-state.ts";
import type { ChatDiscussionPanelSource } from "@ui/pages/chat/chat-pane-panel-source.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import { closeSlot, openSlot } from "@ui/pages/chat/sidebar-layout.ts";
import type { PanelLayout } from "./panel-layout";
import type { PanelScope } from "./panel-scope";

registerChatSessionEnglish();

/** The external discussion of the session, such as a chat channel, where the gateway offers one. */
export function createSessionDiscussion(scope: PanelScope, commit: PanelLayout["commit"]) {
  const { core, context, host, gateway } = scope;
  const discussion = createChatPaneDiscussionState();
  const probes = new Set<string>();
  const revision = signal(0);
  const stop = discussion.subscribe(() => revision.update((value) => value + 1));
  inject(DestroyRef).onDestroy(stop);
  const key = computed(() => host.sessionKey.trim());

  const readState = () => {
    revision();
    return discussion.snapshot.states.get(key());
  };

  const probe = async (sessionKey: string): Promise<void> => {
    const { client } = host;
    if (
      !host.connected ||
      !client ||
      discussion.snapshot.states.has(sessionKey) ||
      probes.has(sessionKey) ||
      !canCallGatewayMethod(context.gateway.snapshot, "session.discussion.info", "operator.read")
    ) {
      return;
    }
    const generation = core.connectionGeneration();
    const isCurrent = () => core.alive() && generation === core.connectionGeneration();
    probes.add(sessionKey);
    try {
      const info = await client.request<SessionDiscussionInfo>("session.discussion.info", {
        sessionKey,
        agentId: resolveChatAgentId(host),
      });
      if (isCurrent()) {
        discussion.record(sessionKey, info.state);
      }
    } catch {
      // Without an answer the pane does not offer a discussion.
    } finally {
      probes.delete(sessionKey);
      if (
        !isCurrent() &&
        core.alive() &&
        host.sessionKey === sessionKey &&
        !discussion.snapshot.states.has(sessionKey)
      ) {
        void probe(sessionKey);
      }
    }
  };

  const owner: ChatDiscussionPanelSource["owner"] = {
    context,
    get connectionGeneration() {
      return core.connectionGeneration();
    },
    sessionDiscussion: discussion,
    sessionDiscussionPanels: new Map(),
  };

  const source = computed((): ChatDiscussionPanelSource | null => {
    const snapshot = gateway();
    revision();
    return host.connected &&
      host.client &&
      canCallGatewayMethod(snapshot, "session.discussion.info", "operator.read")
      ? {
          owner,
          state: host,
          sessionKey: key(),
          generation: core.connectionGeneration(),
          canOpen: canCallGatewayMethod(snapshot, "session.discussion.open", "operator.write"),
          openUrl: discussion.snapshot.openUrls.get(key()) ?? null,
        }
      : null;
  });

  const open = () =>
    untracked(() => {
      const layout = openSlot(host.sidebarLayout, "discussion");
      const panel = layout.columns
        .flatMap((column) => column.panels)
        .find((entry) => entry.slot === "discussion");
      commit(layout);
      if (panel) {
        host.updateSidebarActivePanel(panel.id);
      }
    });

  return {
    source,
    open,
    probe: (sessionKey: string) => void untracked(() => probe(sessionKey)),
    /** The session has a discussion, whether or not it was opened before. */
    available: computed(() => {
      const state = readState();
      return state === "available" || state === "open";
    }),
    action: computed(() => {
      const state = readState();
      if (!key() || state === undefined || state === "none" || !source()) {
        return null;
      }
      const active = host.sidebarLayout.columns.some((column) =>
        column.panels.some((panel) => panel.slot === "discussion"),
      );
      return {
        active,
        label: t(active ? "chat.sessionDiscussion.hide" : "chat.sessionDiscussion.show"),
        onToggle: () => (active ? commit(closeSlot(host.sidebarLayout, "discussion")) : open()),
      };
    }),
    forgetState: (sessionKey: string) => discussion.forgetState(sessionKey),
    forgetOpenUrl: () => discussion.forgetOpenUrl(untracked(key)),
    /** Another connection may answer differently. */
    clear(): void {
      discussion.clear();
      owner.sessionDiscussionPanels.clear();
    },
  };
}

export type SessionDiscussion = ReturnType<typeof createSessionDiscussion>;
