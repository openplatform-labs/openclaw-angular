import { computed, signal, untracked, type WritableSignal } from "@angular/core";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { showToast } from "@ui/lib/toast.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import type { ChatProcessShowRequest } from "@ui/pages/chat/components/chat-details-types.ts";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  closeSlot,
  isSidebarSlotVisible,
  openSlot,
  SIDEBAR_NARROW_BREAKPOINT_PX,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { PaneDetailsView } from "../../../chat/contracts";
import type { MobileHostState } from "./mobile-host";
import type { PanelLayout } from "./panel-layout";
import type { PanelScope } from "./panel-scope";

/** A request that the panel takes once, when it shows itself. */
export type PanelRequest<T> = () => T | undefined;

/** Subagents, processes, context and side chats, which other parts of the pane open. */
export function createBackgroundPanels(
  scope: PanelScope,
  layout: PanelLayout,
  mobile: MobileHostState,
  details: () => PaneDetailsView | null,
) {
  const { core, context, host, inputs, region, selectedRow, usesMobileHost } = scope;
  const subagentsRequest = signal<PanelRequest<string | null> | undefined>(undefined);
  const processesRequest = signal<PanelRequest<ChatProcessShowRequest> | undefined>(undefined);
  const focusOrigin = signal<PanelRequest<HTMLElement | null> | undefined>(undefined);
  /** The side chats of this pane. One draft of a side chat belongs to one such object. */
  const sideChatOwner = {};
  let sideChatLoading = false;

  /** Leaves a request in `slot` until a panel takes it. A newer one replaces it. */
  const leave = <T>(
    slot: WritableSignal<PanelRequest<T> | undefined>,
    read: () => T | undefined,
  ) => {
    const take = () => {
      if (untracked(slot) === take) {
        slot.set(undefined);
      }
      return untracked(read);
    };
    slot.set(take);
  };

  const processesIdentity = () =>
    JSON.stringify([
      gatewayPresentationScope(context.gateway).key,
      host.sessionKey,
      resolveChatAgentId(host),
      selectedRow()?.sessionId,
    ]);

  const request = (
    slot: "subagents" | "processes" | "context",
    intent: "open" | "close" | "toggle",
    processTarget?: ChatProcessShowRequest,
  ) =>
    untracked(() => {
      const shown = usesMobileHost()
        ? layout.isShown(slot)
        : isSidebarSlotVisible(host.sidebarLayout, slot);
      if (intent === "close" || (intent === "toggle" && shown)) {
        layout.commit(closeSlot(host.sidebarLayout, slot));
        return;
      }
      if (slot === "processes") {
        const identity = processesIdentity();
        const target = processTarget ?? { instanceId: null, fromDetails: false };
        leave(processesRequest, () => (processesIdentity() === identity ? target : undefined));
      }
      let origin: HTMLElement | null = null;
      if (core.paneWidth() < SIDEBAR_NARROW_BREAKPOINT_PX) {
        const active = core.element.ownerDocument.activeElement;
        origin = active instanceof HTMLElement && core.element.contains(active) ? active : null;
        leave<HTMLElement | null>(focusOrigin, () => origin);
      }
      layout.commit(openSlot(host.sidebarLayout, slot));
      mobile.navigate({ area: "panels", slot }, origin ?? undefined);
    });

  const focusPanel = async (slot: SidebarSlotId) => {
    const { sessionKey } = host;
    if (!(await core.awaitDomCommit())) {
      return;
    }
    const mounted = region();
    await mounted?.updateComplete;
    if (core.alive() && host.sessionKey === sessionKey && layout.isShown(slot)) {
      mounted?.focusActiveSideTab({ preventScroll: true });
    }
  };

  const showSubagents = (subagentKey: string | null, focus = false) =>
    untracked(() => {
      const { sessionKey } = host;
      leave(subagentsRequest, () => (host.sessionKey === sessionKey ? subagentKey : undefined));
      request("subagents", "open");
      if (focus) {
        void focusPanel("subagents");
      }
    });

  const showProcess = (instanceId?: string) => {
    request("processes", "open", {
      instanceId: instanceId ?? null,
      fromDetails: instanceId !== undefined,
    });
    mobile.navigate({ area: "panels", slot: "processes", backTo: { area: "details" } });
  };

  const openSideChat = async (question: string, draft: string): Promise<boolean> => {
    const split = inputs.onPaneSessionChange();
    if (sideChatLoading || !split || !core.alive()) {
      return false;
    }
    const { sessionKey: parentSessionKey, client } = host;
    const agentId = resolveChatAgentId(host);
    const element = document.activeElement;
    const focused = {
      element,
      value:
        element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement
          ? element.value
          : null,
    };
    const current = () =>
      core.alive() &&
      host.client === client &&
      host.sessionKey === parentSessionKey &&
      resolveChatAgentId(host) === agentId;
    sideChatLoading = true;
    try {
      const sideChat = await retryControlUiImport(
        () => import("@ui/pages/chat/side-chat.runtime.ts"),
      );
      sideChatLoading = false;
      return (
        current() &&
        (await sideChat.openSideChat(
          {
            owner: sideChatOwner,
            context,
            state: host,
            parentSessionKey,
            agentId,
            current,
            focused,
            split: (key, options) => inputs.onPaneSessionChange()?.(inputs.paneId(), key, options),
          },
          question,
          draft,
        ))
      );
    } catch (error) {
      if (current()) {
        showToast({ severity: "error", message: formatUiError(error) });
      }
      return false;
    } finally {
      sideChatLoading = false;
    }
  };

  return {
    subagentsRequest: subagentsRequest.asReadonly(),
    processesRequest: processesRequest.asReadonly(),
    /** The control to focus again when the panel of a narrow pane closes. */
    focusOrigin: focusOrigin.asReadonly(),
    request,
    showSubagents,
    openProcesses: computed(() =>
      selectedRow() || host.currentSessionId ? showProcess : undefined,
    ),
    openContext(): void {
      request("context", "open");
      void focusPanel("context");
    },
    /** From one process back to the details that opened it. */
    returnToDetails(instanceId: string, source: HTMLButtonElement): void {
      const sheet = untracked(() => mobile.present(host.sidebarLayout));
      if (sheet) {
        sheet.back();
      } else {
        request("processes", "close");
        details()?.open(core.element);
      }
      details()?.focusReturnedProcess(instanceId, source);
    },
    openSideChat: (question: string, draft = "") => untracked(() => openSideChat(question, draft)),
  };
}

export type BackgroundPanels = ReturnType<typeof createBackgroundPanels>;
