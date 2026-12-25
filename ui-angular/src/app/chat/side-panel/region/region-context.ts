import { InjectionToken, type Signal } from "@angular/core";
import { readPanelHostedTabs, type PanelHostedTab } from "@ui/components/panel-hosted-tabs.ts";
import type { AgentIdentity } from "@ui/lib/identity-avatar-view.ts";
import type { PresentationBinding } from "@ui/lib/presentation.ts";
import type { MobileSheetScrollFades } from "@ui/pages/chat/chat-mobile-scroll-fades.ts";
import type { SidebarPanelHost } from "@ui/pages/chat/components/chat-sidebar-panel-host.ts";
import type {
  RegionMethods,
  SidebarRegionCallbacks,
} from "@ui/pages/chat/components/chat-sidebar-region-types.ts";
import type { LinkFaviconFetcher } from "@ui/pages/chat/link-favicon-cache.ts";
import type {
  SidebarLayout,
  SidebarPanel,
  SidebarSlotId,
} from "@ui/pages/chat/sidebar-layout-types.ts";
import { sidebarSidePanels } from "@ui/pages/chat/sidebar-layout.ts";
import type { PanelTabFocus } from "../../../shared/panel/tab-strip";
import type { PaneMobileHost, PanePanelDefinition } from "../../contracts";
import type { FilesPanelTab } from "../files/files-panel";

export type ConversationTab = { readonly label: string; readonly avatar: AgentIdentity };

/** The boxes that the region puts panels, header and conversation in. */
export type RegionElements = {
  readonly shell: HTMLElement;
  readonly header: HTMLElement;
  readonly primary: HTMLElement;
  /** Undefined until the code of the panels is loaded. */
  readonly outlet: HTMLElement | undefined;
  /** The sheet of the phone layout. */
  readonly sheet: HTMLElement;
};

/**
 * What the parts of the region read. SidebarRegionView provides itself: all members but `elements`
 * and `attachRuntime` are its inputs. Source: RegionProps.
 */
export interface RegionContext {
  readonly panelIdPrefix: Signal<string>;
  readonly layout: Signal<SidebarLayout>;
  readonly panelDefinitions: Signal<readonly PanePanelDefinition[]>;
  readonly callbacks: Signal<SidebarRegionCallbacks | null>;
  readonly mobileHost: Signal<PaneMobileHost | undefined>;
  readonly presentation: Signal<"desktop" | "mobile" | undefined>;
  readonly narrow: Signal<boolean>;
  readonly availableWidth: Signal<number>;
  readonly sideFocusLocked: Signal<boolean>;
  readonly sideFocusOrigin: Signal<(() => HTMLElement | null | undefined) | undefined>;
  readonly conversationTab: Signal<ConversationTab | undefined>;
  readonly fetchFavicon: Signal<LinkFaviconFetcher | undefined>;
  readonly visualPresentation: Signal<PresentationBinding | undefined>;
  readonly mobileScrollFades: Signal<MobileSheetScrollFades | undefined>;
  readonly onPanelReady: Signal<(() => void) | undefined>;
  /** False when what the files panel shows, such as an app, goes back by itself. */
  readonly canGoBackInFiles: Signal<() => boolean>;
  readonly elements: RegionElements;
  attachRuntime(runtime: RegionMethods, outlet: HTMLElement): () => void;
  /** Height of the tabs in the sheet, or 0 while there are none. */
  readMobileChromeHeight(): number;
}

export const REGION_CONTEXT = new InjectionToken<RegionContext>("SidebarRegionContext");

/** What the header, the panels and the divider need from the loaded part of the region. */
export interface RegionRuntime extends RegionMethods {
  readonly element: HTMLElement;
  /** Changes with the tabs that the panels publish. */
  readonly hostedRevision: Signal<number>;
  /** The header of the side panel. */
  readonly sideHeader: () => HTMLElement | undefined;
  readonly tabFocus: PanelTabFocus;
  /** Panels by their id in the layout. */
  readonly panelElements: ReadonlyMap<string, HTMLDivElement>;
  /** Resolves when the present state is on screen. */
  updateComplete(): Promise<void>;
  refreshHostedTabs(): void;
  registerPanelHost(slot: SidebarSlotId, element: SidebarPanelHost): () => void;
  registerPanelElement(panelId: string, element: HTMLDivElement): () => void;
  /** From the launcher and the menu of panel types. Asks an open panel for another tab. */
  openPanel(slot: SidebarSlotId): void;
  openMobileLauncher(): void;
}

export const REGION_RUNTIME = new InjectionToken<RegionRuntime>("SidebarRegionRuntime");

/**
 * A tab that a panel publishes. `icon` of ui/src is a Solid element. Panels of this package put an
 * icon of `shared/ui/icons` or of @carbon/icons there, or describe the file in `source`.
 */
export type RegionHostedTab = PanelHostedTab & { source?: FilesPanelTab["source"] };

export const readRegionHostedTabs = (
  runtime: Pick<RegionMethods, "readPanelHost">,
  panel: SidebarPanel,
) => readPanelHostedTabs(runtime.readPanelHost(panel.slot));

export function sidebarPanelType(
  definitions: readonly PanePanelDefinition[],
  slot: SidebarSlotId,
): PanePanelDefinition {
  const definition = definitions.find((candidate) => candidate.slot === slot);
  if (!definition) {
    throw new Error(`Missing sidebar panel definition for ${slot}`);
  }
  return definition;
}

/** An empty list of panels has nothing to show in the sheet. Returns whether it was closed. */
export function closeEmptyMobileHost(
  { mobileHost, layout }: Pick<RegionContext, "mobileHost" | "layout">,
  scopeKey: string | undefined,
): boolean {
  const host = mobileHost();
  if (
    !host ||
    host.scopeKey !== scopeKey ||
    host.destination.area !== "panels" ||
    host.destination.page ||
    sidebarSidePanels(layout()).length > 0 ||
    layout().newTab
  ) {
    return false;
  }
  host.close();
  return true;
}
