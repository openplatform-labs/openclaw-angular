/**
 * The other lists of the sidebar. Each loads on demand, so import the file of a view itself in a
 * dynamic import, for example `import("../views/sidebar-automations")`.
 */
export { AppSidebarOnline } from "./app-sidebar-online";
export { automationFilterOptions } from "./automation-filter-options";
export { AutomationsFilter } from "./automations-filter";
export { createCronInventory, type CronInventory } from "./cron-inventory";
export { peopleFilterOptions } from "./people-filter-options";
export { PortalPagesGroup } from "./portal-pages-group";
export { PortalPinLink } from "./portal-pin-link";
export type { RosterHost } from "./roster-host";
export { SidebarAgentRoster } from "./sidebar-agent-roster";
export { SidebarAutomations } from "./sidebar-automations";
export { SidebarCustomize } from "./sidebar-customize";
export { SidebarPortals } from "./sidebar-portals";
export { viewHost, type SidebarNavigationOwner, type SidebarViewHost } from "./sidebar-view-host";
export {
  automationsFilter,
  automationsFiltered,
  DEFAULT_AUTOMATIONS_FILTER,
  setAutomationsFilter,
} from "./substitutes/automations-filter";
