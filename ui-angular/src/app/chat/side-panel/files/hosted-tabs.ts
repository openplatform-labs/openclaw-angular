import { afterRenderEffect, untracked } from "@angular/core";
import {
  notifyPanelHostedTabsChanged,
  type PanelHostedTabsElement,
} from "@ui/components/panel-hosted-tabs.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import type { FilesPanel } from "./files-panel";

/**
 * Publishes the tabs on the element of the panel. The header of the region finds them there with
 * `readPanelHostedTabs`, and an event tells it about changes. Call it once the element exists.
 *
 * A panel outside the document announces nothing. Call the returned function after the element was
 * put back: it announces the changes that were missed, if there are any.
 */
export function publishHostedTabs(
  element: HTMLElement,
  panel: Pick<FilesPanel, "tabs" | "activeTabId" | "selectTab" | "closeTab">,
  options?: AdapterOptions & {
    /** The button that opens the file browser. The header moves it to its own place. */
    actions?: () => HTMLElement | undefined;
  },
): () => void {
  const injector = adapterInjector(publishHostedTabs, options);
  Object.defineProperties(element, {
    hostedTabs: { configurable: true, get: () => [...panel.tabs()] },
    activeHostedTabId: { configurable: true, get: () => panel.activeTabId() },
    hostedActions: { configurable: true, get: () => options?.actions?.() },
    selectHostedTab: { configurable: true, value: panel.selectTab },
    closeHostedTab: { configurable: true, value: panel.closeTab },
  } satisfies Record<keyof Omit<PanelHostedTabsElement, keyof HTMLElement>, PropertyDescriptor>);
  const announce = () => {
    const facts = [
      panel.activeTabId(),
      panel.tabs().map(({ id, label, title, className }) => [id, label, title, className]),
    ];
    if (element.isConnected) {
      notifyPanelHostedTabsChanged(element, facts);
    }
  };
  afterRenderEffect({ write: announce }, { injector });
  return () => untracked(announce);
}
