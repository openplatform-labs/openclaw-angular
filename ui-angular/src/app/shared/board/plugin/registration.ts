import { registerPluginDashboard } from "../../plugin-host/components/dashboard";

/**
 * Lets plugins show the board of a session. Its code loads when a plugin asks for it, so import
 * this file and not index.ts.
 */
export function registerBoardForPlugins(): () => void {
  return registerPluginDashboard(
    async () => (await import("./plugin-session-dashboard")).PluginSessionDashboard,
  );
}
