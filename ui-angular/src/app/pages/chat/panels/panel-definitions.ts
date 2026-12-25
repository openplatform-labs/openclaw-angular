import { computed, untracked, type Signal } from "@angular/core";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { prepareChatBrowserPanel } from "@ui/pages/chat/chat-browser-panel-load.ts";
import { sidebarPanelDefinitions } from "@ui/pages/chat/chat-pane-embedded-panels.ts";
import type { PanePanelDefinition } from "../../../chat/contracts";
import type { PanelScope } from "./panel-scope";
import type { PanelViews, PanePanelData } from "./panel-views";

/**
 * Name, icon, shortcut and availability of every panel. The rules are those of ui/src. They read
 * the files of the session, which may write to them, so the module runs untracked and what decides
 * about a definition is read before.
 */
export function createPanelDefinitions(
  { host, gateway }: PanelScope,
  data: PanePanelData,
  views: PanelViews,
): Signal<readonly PanePanelDefinition[]> {
  /** The slots in the layout, and not the sizes, which change while a divider moves. */
  const openSlots = computed(() =>
    host.sidebarLayout.columns
      .flatMap((column) => column.panels.map((panel) => panel.slot))
      .join("\n"),
  );
  const available = computed(() =>
    JSON.stringify([
      openSlots(),
      host.terminalAvailable,
      host.browserPanelAvailable,
      host.browserPanelUnavailableReason,
      data.subagentsAvailable,
      data.desktopAvailable,
      data.dashboard !== null,
      data.detailContent !== null,
      data.discussion !== null,
      data.discussionAvailable,
      data.discussionOpenUrl,
      data.desktopFocusHref,
      data.presentation,
      Boolean(data.linkReaders?.length),
    ]),
  );

  return computed(() => {
    available();
    gateway();
    void [host.client, host.connected, host.hello, data.pluginPanels];
    // Also follows an English catalog that is registered later.
    void [getLocale(), t("common.loading")];
    return untracked(() =>
      sidebarPanelDefinitions(data).map((definition): PanePanelDefinition => {
        const { content: _content, panelHost: _panelHost, view, ...rest } = definition;
        const { slot } = definition;
        return {
          ...rest,
          available: definition.available && views.supports(slot),
          prepare: definition.prepare && (() => untracked(() => prepareChatBrowserPanel(data))),
          view: view ? views.get(slot) : undefined,
          empty: { description: definition.empty.description },
        };
      }),
    );
  });
}
