import { untracked } from "@angular/core";
import { registryFor } from "@ui/components/overlay-registry.ts";
import type { SidebarPanel } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  isSidebarNewTabActive,
  sidebarActivePanel,
} from "@ui/pages/chat/sidebar-layout.ts";
import {
  closeEmptyMobileHost,
  readRegionHostedTabs,
  type RegionContext,
  type RegionRuntime,
} from "./region-context";

export const NATIVE_CLOSE_EVENT = "openclaw:native-close-focused-panel";
export const NATIVE_FILE_BACK_EVENT = "openclaw:native-file-back";

/** A file or an app is open in the files panel, so the way back leads to the list of files. */
export function hasNativeFileBack(
  context: Pick<RegionContext, "layout">,
  runtime: Pick<RegionRuntime, "hostedRevision" | "readPanelHost">,
  panel: SidebarPanel | null | undefined = sidebarActivePanel(context.layout()),
): boolean {
  runtime.hostedRevision();
  if (panel?.slot !== "workspace") {
    return false;
  }
  const selected = readRegionHostedTabs(runtime, panel)?.activeHostedTabId;
  return Boolean(selected && selected !== "browse");
}

/**
 * The close shortcut and the back gesture of the native apps: they close the tab that has the
 * focus. An event that is not prevented is left to the window. Source: closePanel.
 */
export function createRegionClose(context: RegionContext, runtime: RegionRuntime) {
  /** The part of the region that was used last. */
  let focusedSurface: Element | null = null;

  const surfaceOf = (event: Event, active: SidebarPanel | null | undefined): Element | null => {
    if (event.type === NATIVE_FILE_BACK_EVENT) {
      return (active && runtime.panelElements.get(active.id)) ?? null;
    }
    // The window of a tab of the browser panel is not part of the page: it names its panel.
    const detail: unknown = event instanceof CustomEvent ? event.detail : undefined;
    const scope =
      typeof detail === "object" && detail !== null && "browserScope" in detail
        ? detail.browserScope
        : undefined;
    if (typeof scope === "string") {
      const browser = runtime.readPanelHost("browser");
      return browser?.dataset["nativeBrowserScope"] === scope
        ? browser.closest("[data-region]")
        : null;
    }
    const { activeElement } = document;
    const frame =
      activeElement instanceof HTMLIFrameElement ? activeElement.closest("[data-region]") : null;
    return frame ?? focusedSurface;
  };

  const close = async (event: Event): Promise<void> => {
    const callbacks = context.callbacks();
    const layout = context.layout();
    if (event.defaultPrevented || !callbacks) {
      return;
    }
    const fileBack = event.type === NATIVE_FILE_BACK_EVENT;
    const active = fileBack
      ? layout.columns[0]?.panels.find((panel) => panel.slot === "workspace")
      : sidebarActivePanel(layout);
    if (
      fileBack
        ? !hasNativeFileBack(context, runtime, active) || !context.canGoBackInFiles()()
        : !layout.open || (layout.expanded && !layout.expandedSide)
    ) {
      return;
    }
    const surface = surfaceOf(event, active);
    const provisional = !fileBack && isSidebarNewTabActive(layout);
    const desktop = context.presentation() === "desktop";
    if (
      (!active && !provisional) ||
      (desktop && active?.slot === "conversation") ||
      !surface?.isConnected ||
      surface.closest(".sidebar-region") !== context.elements.shell ||
      (!fileBack && !surface.matches('[data-region="side"], [data-region-header="side"]')) ||
      surface.closest('[hidden], [inert], [aria-hidden="true"]')
    ) {
      return;
    }
    const overlays = registryFor(document);
    if (
      document.openClawModalLayers?.size ||
      [...overlays.members.keys()].some(
        ({ surface: modal }) =>
          modal instanceof HTMLDialogElement && modal.open && modal.isConnected,
      )
    ) {
      if (fileBack) {
        event.preventDefault();
        overlays.stack.at(-1)?.request(false);
      }
      return;
    }
    event.preventDefault();

    const header =
      active && active.id === layout.mainPanelId ? null : (runtime.sideHeader() ?? null);
    focusedSurface = header;
    const prefix = context.panelIdPrefix();
    const mobileScope = context.mobileHost()?.scopeKey;
    const current = () =>
      runtime.element.isConnected &&
      context.panelIdPrefix() === prefix &&
      context.mobileHost()?.scopeKey === mobileScope;
    const finish = async () => {
      await runtime.updateComplete();
      if (!current() || closeEmptyMobileHost(context, mobileScope)) {
        return;
      }
      if (context.layout().open && focusedSurface === header && header?.isConnected) {
        runtime.focusActiveSideTab();
      }
    };

    if (provisional) {
      callbacks.newTab?.close();
      await finish();
      return;
    }
    if (!active) {
      return;
    }
    const hosted = readRegionHostedTabs(runtime, active);
    const tabId = hosted?.activeHostedTabId;
    if (hosted && tabId && hosted.hostedTabs.some((tab) => tab.id === tabId)) {
      const closed = await hosted.closeHostedTab(tabId);
      await runtime.updateComplete();
      if (
        closed !== false &&
        closed !== "verified" &&
        (context.presentation() === "desktop" || context.mobileHost()) &&
        current() &&
        sidebarActivePanel(context.layout())?.id === active.id &&
        readRegionHostedTabs(runtime, active) === hosted &&
        hosted.hostedTabs.length === 0
      ) {
        context.callbacks()?.closeSlot(active.slot);
        runtime.refreshHostedTabs();
      }
      await finish();
      return;
    }
    callbacks.closeSlot(active.slot);
    runtime.refreshHostedTabs();
    await finish();
  };

  return {
    trackFocus(event: Event): void {
      const surface = event
        .composedPath()
        .find(
          (node): node is Element =>
            node instanceof Element && node.matches("[data-region], [data-region-header]"),
        );
      focusedSurface =
        surface && surface.closest(".sidebar-region") === context.elements.shell ? surface : null;
    },
    close: (event: Event): void => void untracked(() => close(event)),
    forget(): void {
      focusedSurface = null;
    },
  };
}
