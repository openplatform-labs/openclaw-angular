import { DestroyRef, inject, signal, untracked } from "@angular/core";
import { availableLinkReaders } from "@ui/app/link-reader-routing.ts";
import { resolveLinkReaderTarget } from "@ui/components/link-reader-target.ts";
import {
  BROWSER_PANEL_TOGGLE_EVENT,
  DESKTOP_PANEL_TOGGLE_EVENT,
  LINK_READER_PANEL_TOGGLE_EVENT,
  PLUGIN_PANEL_TOGGLE_EVENT,
  PORTAL_PANEL_TOGGLE_EVENT,
  TERMINAL_PANEL_DOCK_BOTTOM_EVENT,
  TERMINAL_PANEL_TOGGLE_EVENT,
  type PluginPanelToggleDetail,
} from "@ui/components/panel-toggle-contract.ts";
import {
  clearSessionPanelToggle,
  panelToggleSessionKey,
  takeSessionPanelToggle,
  type SessionPanelToggleSlot,
} from "@ui/components/session-panel-toggle-buffer.ts";
import {
  terminalIntentQueue,
  terminalToggleIntent,
} from "@ui/components/terminal/terminal-pending-actions.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import {
  closeSlot,
  openSlot,
  setSidebarDock,
  setSidebarExpanded,
  toggleSidebarPanelExpanded,
  type SidebarLayout,
  type SidebarSlotId,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import type { PanePanels, PanePanelToggles } from "../../../chat/contracts/pane-panels";

type PendingToggle = { readonly events: Event[]; readonly sessionKey: string };

const PANEL_TOGGLE_EVENTS = [
  [TERMINAL_PANEL_TOGGLE_EVENT, "terminal"],
  [BROWSER_PANEL_TOGGLE_EVENT, "browser"],
  [LINK_READER_PANEL_TOGGLE_EVENT, "link-reader"],
  [DESKTOP_PANEL_TOGGLE_EVENT, "desktop"],
  [PORTAL_PANEL_TOGGLE_EVENT, "portal"],
] as const;

const findPanel = (layout: SidebarLayout, slot: SidebarSlotId) =>
  layout.columns.flatMap((column) => column.panels).find((panel) => panel.slot === slot);

function expandPanel(layout: SidebarLayout, slot: SidebarSlotId, expanded: unknown): SidebarLayout {
  const panel = findPanel(layout, slot);
  if (!panel || typeof expanded !== "boolean") {
    return layout;
  }
  return expanded && panel.id !== layout.mainPanelId
    ? toggleSidebarPanelExpanded(layout, panel.id)
    : setSidebarExpanded(layout, expanded);
}

/**
 * Opens and closes the panels of this pane on the window events with which other parts of the app
 * ask for one. An event waits until its panel is mounted, which `flush` reports.
 */
export function createPanelToggles(core: PaneCore, panels: PanePanels): PanePanelToggles {
  const { context, host } = core;
  const requests = new Map<SessionPanelToggleSlot, PendingToggle>();
  const pending = signal<ReadonlySet<SessionPanelToggleSlot>>(new Set());
  const delivering = new WeakSet<PendingToggle>();

  const isTarget = () => core.alive() && untracked(() => core.active() && core.presented());
  const region = () => untracked(panels.region);
  const publish = () => pending.set(new Set(requests.keys()));
  const forget = (slot: SessionPanelToggleSlot) => {
    if (requests.delete(slot)) {
      publish();
    }
  };
  const canOpenLink = (url: unknown) => {
    const readers = availableLinkReaders(context.gateway.snapshot);
    return (
      isTarget() &&
      host.connected &&
      Boolean(host.client) &&
      readers.length > 0 &&
      (typeof url !== "string" || Boolean(resolveLinkReaderTarget(url, readers)))
    );
  };
  const show = (layout: SidebarLayout, slot: SidebarSlotId, source?: HTMLElement) => {
    panels.commitSidebarLayout(layout);
    panels.navigateMobileHost({ area: "panels", slot }, source);
  };

  const togglePlugin = (event: Event) => {
    if (!isTarget() || !(event instanceof CustomEvent)) {
      return;
    }
    // SAFETY: the typed host SDK and the validated ui.command adapter own this event.
    const detail = event.detail as PluginPanelToggleDetail;
    const key = `${detail.pluginId}/${detail.panelId}` as const;
    if (
      !context.plugins.registrations("panels").some((panel) => panel.key === key) ||
      !areUiSessionKeysEquivalent(detail.sessionKey, host.sessionKey) ||
      (detail.agentId && detail.agentId !== resolveChatAgentId(host))
    ) {
      return;
    }
    const slot = `plugin:${key}` as const;
    clearSessionPanelToggle(slot, event);
    let layout = detail.open
      ? openSlot(host.sidebarLayout, slot)
      : closeSlot(host.sidebarLayout, slot);
    if (detail.dock) {
      layout = setSidebarDock(layout, detail.dock);
    }
    if (detail.open) {
      show(expandPanel(layout, slot, detail.expanded), slot);
    } else {
      panels.commitSidebarLayout(layout);
    }
  };

  const deliver = (slot: SessionPanelToggleSlot) => {
    const request = requests.get(slot);
    if (!isTarget() || !request) {
      return;
    }
    if (request.sessionKey !== host.sessionKey || !findPanel(host.sidebarLayout, slot)) {
      forget(slot);
      return;
    }
    if (delivering.has(request) || !region()?.readPanelHost(slot)) {
      return;
    }
    const isCurrent = () =>
      requests.get(slot) === request && isTarget() && host.sessionKey === request.sessionKey;
    const run = async () => {
      if (!(await core.awaitDomCommit()) || !isCurrent()) {
        return;
      }
      const view = region();
      await view?.awaitPanelCommit(slot);
      for (const event of request.events) {
        if (!isCurrent()) {
          return;
        }
        if (
          slot !== "link-reader" ||
          canOpenLink(event instanceof CustomEvent && event.detail?.url)
        ) {
          view?.deliverPanelEvent(slot, event);
        }
      }
    };
    delivering.add(request);
    void run().finally(() => {
      delivering.delete(request);
      if (requests.get(slot) === request) {
        forget(slot);
      }
    });
  };

  const toggle = (slot: (typeof PANEL_TOGGLE_EVENTS)[number][1], event: Event) => {
    if (!isTarget()) {
      return;
    }
    const requestedSession = panelToggleSessionKey(event);
    if (requestedSession && !areUiSessionKeysEquivalent(requestedSession, host.sessionKey)) {
      return;
    }
    const detail = event instanceof CustomEvent ? event.detail : null;
    clearSessionPanelToggle(slot, event);
    if (slot === "link-reader") {
      if (detail?.open !== false && !canOpenLink(detail?.url)) {
        return;
      }
      // Tells the link that it opened here, so that the browser does not open it too.
      event.preventDefault();
    }
    if (detail?.open === false) {
      forget(slot);
      panels.commitSidebarLayout(closeSlot(host.sidebarLayout, slot));
      return;
    }
    let layout = openSlot(host.sidebarLayout, slot);
    if (detail?.dock === "right" || detail?.dock === "bottom") {
      layout = setSidebarDock(layout, detail.dock);
    }
    const panel = findPanel(layout, slot);
    if (panel && slot === "desktop" && requestedSession) {
      if (typeof detail?.environmentId === "string") {
        panel.environmentId = detail.environmentId;
      }
    } else if (panel && slot === "portal") {
      if (typeof detail?.portalId === "string") {
        panel.portalId = detail.portalId;
        delete panel.environmentId;
      } else if (typeof detail?.environmentId === "string") {
        panel.environmentId = detail.environmentId;
        delete panel.portalId;
      }
    }
    layout = expandPanel(layout, slot, detail?.expanded);
    if (slot === "terminal") {
      const intent = terminalToggleIntent(event, resolveChatAgentId(host));
      const mounted = region()?.activateTerminalHost() ?? false;
      if (intent) {
        void terminalIntentQueue.queue(intent, { deferUntilHostChange: !mounted });
      }
      show(layout, slot);
      return;
    }
    const source =
      slot === "link-reader" && detail?.trigger instanceof HTMLAnchorElement
        ? detail.trigger
        : undefined;
    const waiting = requests.get(slot);
    if (slot === "link-reader" && waiting?.sessionKey === host.sessionKey) {
      waiting.events.push(event);
      show(layout, slot, source);
      return;
    }
    requests.set(slot, { events: [event], sessionKey: host.sessionKey });
    publish();
    show(layout, slot, source);
    deliver(slot);
  };

  const stops = [
    ...PANEL_TOGGLE_EVENTS.map(([name, slot]) =>
      listen(window, name, (event) => toggle(slot, event)),
    ),
    listen(window, PLUGIN_PANEL_TOGGLE_EVENT, togglePlugin),
    listen(window, TERMINAL_PANEL_DOCK_BOTTOM_EVENT, () => {
      if (!isTarget()) {
        return;
      }
      const next = closeSlot(host.sidebarLayout, "terminal");
      if (untracked(panels.sessionPresentation) !== "mobile") {
        next.open = host.sidebarLayout.open;
      }
      host.updateSidebarLayout(next);
    }),
  ];

  const toggles: PanePanelToggles = {
    pending: pending.asReadonly(),
    flush: () => {
      if (!isTarget()) {
        return;
      }
      // Events that arrived before any pane could take them.
      for (const { key } of context.plugins.registrations("panels")) {
        let event: Event | null;
        while (
          (event = takeSessionPanelToggle(
            `plugin:${key}`,
            host.sessionKey,
            resolveChatAgentId(host),
          ))
        ) {
          togglePlugin(event);
        }
      }
      for (const [, slot] of PANEL_TOGGLE_EVENTS) {
        let event: Event | null;
        while ((event = takeSessionPanelToggle(slot, host.sessionKey))) {
          toggle(slot, event);
        }
      }
      for (const slot of [...requests.keys()]) {
        deliver(slot);
      }
    },
  };
  const release = panels.registerPanelToggles(toggles);
  inject(DestroyRef).onDestroy(() => {
    release();
    for (const stop of stops) {
      stop();
    }
    requests.clear();
  });
  return toggles;
}
