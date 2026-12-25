import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import {
  createChatPaneRails,
  openPreferredSidebarPanel,
  releaseAttachmentWorkspaceOwner,
} from "@ui/pages/chat/chat-pane-rails.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import {
  getSessionWorkspace,
  sessionWorkspaceForHost,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type { SessionWorkspaceState } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import { resolveSessionDiffSidebarContent } from "@ui/pages/chat/components/chat-session-workspace.ts";
import type { SidebarSelection } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import { closeSlot, isSidebarSlotVisible } from "@ui/pages/chat/sidebar-layout.ts";
import type { PanelLayout } from "./panel-layout";
import type { PanelScope } from "./panel-scope";

type Rails = ReturnType<typeof createChatPaneRails>;
type PreparedRails = {
  readonly rails: Rails;
  readonly workspace: SessionWorkspaceState;
  /** The changes of the session, which the detail panel shows when nothing else is open. */
  readonly sessionDiff: SidebarSelection | null;
};

/**
 * Opens and closes panels and prepares the files of the session. Preparing them may start to read
 * and so publishes, which is why it runs in an effect. The commands always act on the layout of
 * the moment and not on the one that was prepared.
 */
export function createPanelRails(
  scope: PanelScope,
  layout: PanelLayout,
  ports: {
    onPanelOpened: (slot: SidebarSlotId) => void;
    openSideChat: () => void;
    /** Something can show this panel. */
    supports: (slot: SidebarSlotId) => boolean;
  },
) {
  const { core, host, inputs, gateway, sessionPresentation, usesMobileHost } = scope;
  const published = signal(0);
  const stop = sessionWorkspaceForHost(host).subscribe(() =>
    published.update((value) => value + 1),
  );
  inject(DestroyRef).onDestroy(stop);

  const isVisible = (slot: SidebarSlotId) =>
    isSidebarSlotVisible(usesMobileHost() ? layout.shown() : layout.saved(), slot);
  const open = (slot: SidebarSlotId): void =>
    untracked(() => {
      if (slot === "companion") {
        ports.openSideChat();
        return;
      }
      layout.commit(openPreferredSidebarPanel(host, layout.saved(), slot));
      ports.onPanelOpened(slot);
    });
  const close = (slot: SidebarSlotId): void =>
    untracked(() => {
      releaseAttachmentWorkspaceOwner(host, slot);
      layout.commit(closeSlot(layout.saved(), slot));
    });
  const toggle = (slot: SidebarSlotId) => () =>
    untracked(() => (isVisible(slot) ? close(slot) : open(slot)));
  const toggleDock = (offered: unknown, slot: SidebarSlotId) =>
    offered && ports.supports(slot) ? toggle(slot) : undefined;

  const prepare = (presented: boolean, previous?: PreparedRails): PreparedRails => {
    const { sessionWorkspace } = createChatPaneRails({
      state: host,
      sidebarLayout: layout.saved(),
      visibleLayout: usesMobileHost() ? layout.shown() : undefined,
      presentationId: inputs.presentationId(),
      presentation: sessionPresentation(),
      sessionTitle: core.title(),
      paneLabel: inputs.paneLabel(),
      presented,
      gatewaySnapshot: gateway(),
      updateSidebarLayout: layout.commit,
    });
    const { onToggleTerminal, onToggleBrowser, onToggleDesktop } = sessionWorkspace;
    const sessionDiff = resolveSessionDiffSidebarContent(host);
    return {
      workspace: getSessionWorkspace(host),
      sessionDiff: sameNotice(previous?.sessionDiff, sessionDiff)
        ? (previous?.sessionDiff ?? null)
        : sessionDiff,
      rails: {
        openPanelSlot: open,
        closePanelSlot: close,
        onFindWorkspaceFile: (target) => {
          if (sessionWorkspace.onFindWorkspaceFile(target)) {
            open("workspace");
          }
        },
        sessionWorkspace: {
          ...sessionWorkspace,
          onToggleCollapsed: toggle("workspace"),
          onToggleTerminal: toggleDock(onToggleTerminal, "terminal"),
          onToggleBrowser: toggleDock(onToggleBrowser, "browser"),
          onToggleDesktop: toggleDock(onToggleDesktop, "desktop"),
        },
      },
    };
  };

  /** Everything but the files store that the preparation depends on. */
  const dependencies = computed(
    () => [
      layout.saved(),
      layout.shown(),
      usesMobileHost(),
      sessionPresentation(),
      inputs.presentationId(),
      inputs.paneLabel(),
      core.title(),
      core.presented(),
      gateway(),
      host.sessionKey,
      host.connected,
      host.client,
      host.connectionEpoch,
      host.hello,
      host.agentsList,
      host.settings,
      host.sidebarContent,
      host.terminalAvailable,
      host.browserPanelAvailable,
      host.sessionWorkspaceReadDisabledReason,
      host.sessionWorktreeRemoved,
      resolveChatAgentId(host),
    ],
    { equal: () => false },
  );
  const prepared = signal<PreparedRails | null>(null);
  effect(() => {
    dependencies();
    published();
    untracked(() => prepared.set(prepare(core.presented(), prepared() ?? undefined)));
  });
  // What is asked before the first effect gets the same answer, without starting a read.
  const first = computed(() => untracked(() => prepare(false)));
  const current = computed(() => prepared() ?? first());

  return {
    rails: computed(() => current().rails),
    /** Changed in place by the files store, so it notifies each time that publishes. */
    workspace: computed(() => current().workspace, { equal: () => false }),
    sessionDiff: computed(() => current().sessionDiff),
    open,
    close,
  };
}

export type PanelRails = ReturnType<typeof createPanelRails>;

/** A notice in place of the changes is a new object each time. */
function sameNotice(
  previous: SidebarSelection | null | undefined,
  next: SidebarSelection | null,
): boolean {
  return (
    previous?.kind === "unavailable" &&
    next?.kind === "unavailable" &&
    previous.message === next.message &&
    previous.permission === next.permission
  );
}
