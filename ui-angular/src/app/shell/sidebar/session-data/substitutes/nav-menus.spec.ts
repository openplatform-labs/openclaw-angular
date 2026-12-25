import type { GatewayControlUiPluginTab } from "@ui/api/gateway.ts";
import { isSidebarRouteActive, sidebarPluginTabs } from "./nav-menus";

it("marks a hub for the pages below it", () => {
  expect(isSidebarRouteActive(undefined, "sessions")).toBe(false);
  expect(isSidebarRouteActive("sessions", "sessions")).toBe(true);
  expect(isSidebarRouteActive("skills", "plugins")).toBe(true);
  expect(isSidebarRouteActive("appearance", "config")).toBe(true);
  expect(isSidebarRouteActive("chat", "config")).toBe(false);
  expect(isSidebarRouteActive("cron", "cron")).toBe(true);
  expect(isSidebarRouteActive("cron", "chat")).toBe(false);
});

it("lists plugin tabs by group and leaves out those of the settings page", () => {
  const tab = (id: string, extra: Partial<GatewayControlUiPluginTab> = {}) => ({
    pluginId: "demo",
    id,
    label: id,
    ...extra,
  });
  expect(
    sidebarPluginTabs([
      tab("agent", { group: "agent" }),
      tab("none"),
      tab("hidden", { placement: "settings" }),
      tab("control", { group: "control" }),
    ]).map(({ id }) => id),
  ).toEqual(["none", "control", "agent"]);
  expect(sidebarPluginTabs(undefined)).toEqual([]);
});
