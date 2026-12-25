import { loadPluginDashboard } from "../../plugin-host/components/dashboard";
import { PluginSessionDashboard } from "./plugin-session-dashboard";
import { registerBoardForPlugins } from "./registration";

it("offers the board to plugins until it is taken back", async () => {
  await expect(loadPluginDashboard()).rejects.toThrow(
    "The session dashboard is not available to plugins here.",
  );
  const release = registerBoardForPlugins();
  expect(await loadPluginDashboard()).toBe(PluginSessionDashboard);
  release();
  await expect(loadPluginDashboard()).rejects.toThrow();
});
