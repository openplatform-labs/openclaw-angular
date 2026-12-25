import { DestroyRef, effect, inject, untracked } from "@angular/core";
import {
  MCP_APP_OPEN_EVENT,
  type McpAppOpenDetail,
  type McpAppOpenEventDetail,
} from "@ui/components/mcp-app-launch.ts";
import {
  MCP_APP_CONTEXT_EVENT,
  MCP_APP_FILE_OPEN_EVENT,
  MCP_APP_MESSAGE_EVENT,
  WIDGET_PROMPT_EVENT,
  type McpAppContextEventDetail,
  type McpAppFileOpenEventDetail,
  type McpAppMessageEventDetail,
  type WidgetPromptEventDetail,
} from "@ui/components/mcp-app-pane-events.ts";
import { t } from "@ui/i18n/index.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { publishMcpAppContext } from "@ui/lib/mcp-app-context.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { chatOutboxOwner } from "@ui/pages/chat/chat-outbox-owner.ts";
import { sessionWorkspaceForHost } from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import { openSessionWorkspaceFile } from "@ui/pages/chat/components/chat-session-workspace.ts";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import type { PanelScope } from "./panel-scope";

registerMcpAppEnglish();

/**
 * Opens MCP apps as files of the pane, and answers what the app frames inside the pane ask for:
 * a message, a new conversation, a file, or a place in the side region.
 */
export function createMcpApps(scope: PanelScope, onPanelOpened: (slot: SidebarSlotId) => void) {
  const { core, context, host, inputs, gateway } = scope;
  const retirements = new Set<() => void>();
  let launched: McpAppOpenDetail | undefined;
  let destroyed = false;

  const isShown = (sessionKey: string) =>
    untracked(core.presented) && sessionKey === host.sessionKey;

  /** Ends the app when its tab, its session or its gateway is gone. */
  const observeRetirement = (launch: McpAppOpenDetail, retire: () => void) => {
    const workspace = sessionWorkspaceForHost(host);
    const check = () => {
      const { state } = workspace;
      const content = state?.previews.find((entry) => entry.id === state.activePreviewId)?.content;
      const { client, phase } = context.gateway.snapshot;
      if (
        destroyed ||
        state?.sessionKey !== host.sessionKey ||
        state?.connectionEpoch !== host.connectionEpoch ||
        content?.kind !== "mcp-app" ||
        content.launch !== launch ||
        client !== launch.owner ||
        phase !== "connected"
      ) {
        retire();
      }
    };
    retirements.add(retire);
    const stopWorkspace = workspace.subscribe(check);
    const stopGateway = context.gateway.subscribe(check);
    check();
    return () => {
      retirements.delete(retire);
      stopWorkspace();
      stopGateway();
    };
  };

  const open = (launch: McpAppOpenDetail, fileSuffix = "") => {
    const { serverName, entrypoint, settings } = launch;
    const slot = host.handleOpenSidebar({
      kind: "mcp-app",
      title: entrypoint.title,
      launch,
      observeRetirement: (retire) => observeRetirement(launch, retire),
      fileTab: {
        id: `mcp-app:${serverName}/${entrypoint.toolName}:${settings ? "settings" : "app"}${fileSuffix}`,
        label: entrypoint.title,
      },
    });
    if (slot) {
      onPanelOpened(slot);
    }
  };

  const respondToMessage = async (detail: McpAppMessageEventDetail): Promise<boolean> => {
    const { client } = context.gateway.snapshot;
    const connection = client?.connectionGeneration;
    const readAgent = () => host.assistantAgentId || inputs.agentId() || "";
    const agentId = readAgent();
    const selection = context.agentSelection.intentRevision;
    const ownerChanged = () =>
      !core.alive() ||
      host.client !== client ||
      context.gateway.snapshot.client !== client ||
      client?.connectionGeneration !== connection ||
      context.agentSelection.intentRevision !== selection ||
      host.sessionKey !== detail.sessionKey ||
      readAgent() !== agentId;
    if (detail.target !== "new") {
      const { sendMcpAppActiveMessage } = await import("@ui/lib/mcp-app-message.ts");
      return ownerChanged() ? false : sendMcpAppActiveMessage(host, context, detail.content);
    }
    const request = chatOutboxOwner(host).admissions.beginRequest(
      host,
      { sessionKey: host.sessionKey },
      generateUUID(),
    );
    try {
      const { sendMcpAppNewConversation } = await import("@ui/lib/mcp-app-new-conversation.ts");
      return request.signal.aborted || ownerChanged()
        ? false
        : await sendMcpAppNewConversation(context, agentId, detail, request.signal);
    } finally {
      request.release();
    }
  };

  const receiveMessage = (event: CustomEvent<McpAppMessageEventDetail>) => {
    if (!event.defaultPrevented && isShown(event.detail.sessionKey)) {
      event.preventDefault();
      const { respond } = event.detail;
      respondToMessage(event.detail).then(respond, () => respond(false));
    }
  };

  const receiveFile = (event: CustomEvent<McpAppFileOpenEventDetail>) => {
    if (!event.defaultPrevented && isShown(event.detail.sessionKey)) {
      event.preventDefault();
      void openSessionWorkspaceFile(host, { path: event.detail.path });
      event.detail.respond(true);
    }
  };

  const receiveOpen = (event: CustomEvent<McpAppOpenEventDetail>) => {
    const { detail } = event;
    if (event.defaultPrevented || !isShown(detail.sessionKey)) {
      return;
    }
    if ("present" in detail) {
      event.preventDefault();
      detail.present({ state: host, openAppPanel: onPanelOpened });
    } else if (detail.owner === context.gateway.snapshot.client) {
      event.preventDefault();
      open(detail, `:${detail.filePath ?? ""}`);
    }
  };

  const receiveContext = (event: CustomEvent<McpAppContextEventDetail>) => {
    const { detail } = event;
    const { client } = context.gateway.snapshot;
    const view = event
      .composedPath()
      .find(
        (node): node is HTMLElement =>
          node instanceof HTMLElement && node.localName === "mcp-app-view",
      );
    if (client && view && detail.sessionKey === host.sessionKey) {
      publishMcpAppContext(client, {
        ...detail,
        agentId: host.assistantAgentId ?? undefined,
        title: view.title || t("mcpApp.title"),
      });
    }
  };

  const receivePrompt = ({ detail }: CustomEvent<WidgetPromptEventDetail>) => {
    const text = typeof detail?.text === "string" ? detail.text.trim() : "";
    if (text) {
      void (detail.widgetPrompt === true
        ? host.handleSendChat(text, { widgetPrompt: true })
        : host.handleSendChat(text));
    }
  };

  /** Only the frames of the pane send these events, and always as custom events. */
  const receive =
    <Detail>(handler: (event: CustomEvent<Detail>) => void) =>
    (event: Event) => {
      if (event instanceof CustomEvent) {
        untracked(() => handler(event));
      }
    };
  const { element } = core;
  const stops = [
    listen(element, MCP_APP_MESSAGE_EVENT, receive(receiveMessage)),
    listen(element, MCP_APP_FILE_OPEN_EVENT, receive(receiveFile)),
    listen(element, MCP_APP_CONTEXT_EVENT, receive(receiveContext)),
    listen(element, MCP_APP_OPEN_EVENT, receive(receiveOpen)),
    listen(element, WIDGET_PROMPT_EVENT, receive(receivePrompt)),
  ];
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    for (const retire of [...retirements]) {
      retire();
    }
    for (const stop of stops) {
      stop();
    }
  });

  // Each launch opens once, as soon as its session and its gateway are the ones shown.
  effect(() => {
    const launch = inputs.mcpAppLaunch();
    if (
      launch &&
      launched !== launch &&
      launch.owner === gateway().client &&
      launch.sessionKey === host.sessionKey
    ) {
      launched = launch;
      untracked(() => open(launch));
    }
  });
}
