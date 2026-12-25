/*
 * The side region of a conversation: tabs, resizing, docking and the sheet of the phone layout.
 *
 * - `<app-pane-sidebar-region>` for a chat pane, `<app-sidebar-region-view>` for any other owner.
 * - Panels come through PANE_PANEL_VIEWS. The root of a panel that has tabs or answers toggle
 *   events carries SidebarPanelHostDirective.
 * - `lazyPaneView` loads the code of a panel when it is first shown.
 * - `createSessionPanel` and `SessionPanelGroups` are the common part of the panels of subagents
 *   and processes.
 */
export { PaneSidebarRegion } from "./pane-sidebar-region";
export { PaneViewOutlet } from "./pane-view-outlet";
export { REGISTER_PANEL_HOST, SidebarPanelHostDirective, type RegisterPanelHost } from "./panel-host";
export type { ConversationTab, RegionHostedTab } from "./region-context";
export { ScrollPortDirective } from "./mobile-panel-launcher";
export { lazyPaneView, PANEL_DEFINITION, PanelPlaceholder } from "./sidebar-panel";
export {
  createSessionPanel,
  SessionPanelGroups,
  type SessionPanelInputs,
} from "./session-panel";
export { SidebarRegionView } from "./sidebar-region-view";
