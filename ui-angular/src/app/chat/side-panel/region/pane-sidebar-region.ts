import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  untracked,
} from "@angular/core";
import type { PresentationBinding } from "@ui/lib/presentation.ts";
import { getSessionWorkspace } from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import { resolveChatLinkFaviconFetcher } from "@ui/pages/chat/link-favicon-loader.ts";
import { PANE_SIDE_REGION } from "../../../pages/chat/panels/side-region";
import { flag } from "../../../shared/carbon/carbon-element";
import { PANE_CORE, PANE_PANELS, type PaneRegionView, type PaneView } from "../../contracts";
import { SidebarRegionView } from "./sidebar-region-view";

/**
 * The side region of a chat pane, bound to PANE_CORE, PANE_PANELS and PANE_SIDE_REGION:
 *
 *     <app-pane-sidebar-region [header]="header" [background]="background" [primary]="chat" />
 *
 * The panels come from PANE_PANEL_VIEWS. Source: the renderSidebarRegion call in
 * chat-pane-layout-render.ts.
 */
@Component({
  selector: "app-pane-sidebar-region",
  imports: [SidebarRegionView],
  template: `
    <app-sidebar-region-view
      [presentationId]="core.inputs.presentationId()"
      [panelIdPrefix]="region.panelIdPrefix()"
      [layout]="panels.layout()"
      [panelDefinitions]="panels.definitions()"
      [callbacks]="panels.callbacks()"
      [narrow]="region.narrow()"
      [availableWidth]="region.availableWidth()"
      [presentation]="region.presentation()"
      [mobileHost]="panels.mobileHost()"
      [mobileScrollFades]="region.scrollFades"
      [visualPresentation]="visualPresentation()"
      [externalPanelsToggle]="externalPanelsToggle()"
      [conversationTab]="region.conversationTab()"
      [fetchFavicon]="fetchFavicon()"
      [sideFocusLocked]="region.sideFocusLocked()"
      [sideFocusOrigin]="region.sideFocusOrigin()"
      [canGoBackInFiles]="canGoBackInFiles"
      [header]="header()"
      [background]="background()"
      [primary]="primary()"
      [onPanelReady]="panelReady"
      [onRegionViewRef]="register"
      [onRegionElementRef]="onRegionElementRef()"
      [onHeaderElementRef]="onHeaderElementRef()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneSidebarRegion {
  readonly header = input<PaneView>();
  readonly background = input<PaneView>();
  readonly primary = input<PaneView>();
  readonly visualPresentation = input<PresentationBinding>();
  readonly externalPanelsToggle = input(false, { transform: flag });
  readonly onRegionElementRef = input<(element: HTMLElement) => void | (() => void)>();
  readonly onHeaderElementRef = input<(element: HTMLElement) => void | (() => void)>();

  protected readonly core = inject(PANE_CORE);
  protected readonly panels = inject(PANE_PANELS);
  protected readonly region = inject(PANE_SIDE_REGION);
  protected readonly fetchFavicon = computed(() => resolveChatLinkFaviconFetcher(this.core.host));

  protected readonly panelReady = () => this.region.panelReady();
  protected readonly register = (view: PaneRegionView) => this.panels.registerRegion(view);
  /** An app has its own way back, and the list of files is where the way back leads. */
  protected readonly canGoBackInFiles = () =>
    untracked(() => {
      const { previews, activePreviewId } = getSessionWorkspace(this.core.host);
      const preview = previews.find((entry) => entry.id === activePreviewId);
      return !preview?.catalogVisible && preview?.content.kind !== "mcp-app";
    });
}
