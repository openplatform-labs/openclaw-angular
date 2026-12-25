/**
 * The parts of the settings around their pages. These two are small, for the template of the
 * shell. Everything else loads with them, and is imported from its own file:
 * `settings-save-indicator` for pages that show the save state themselves.
 */
export { LazySettingsFeedback } from "./lazy-settings-feedback";
export { LazySettingsSidebar } from "./lazy-settings-sidebar";
export type { SettingsSidebarProps } from "./settings-sidebar-props";
