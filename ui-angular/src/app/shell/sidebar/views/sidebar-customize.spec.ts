import { SidebarCustomize } from "./sidebar-customize";
import { startView } from "./testing/view-fixture";

const plugin = (id: string, extra: object = {}) => ({
  id,
  name: id,
  installed: true,
  enabled: true,
  origin: "global",
  ...extra,
});

it("lists the installed plugins, those of the reader first and the newest on top", async () => {
  const { content, onNavigate, texts, until } = await startView(SidebarCustomize, {
    handlers: {
      "plugins.list": () => ({
        plugins: [
          plugin("Bundled", { origin: "bundled" }),
          plugin("Older", { installedAt: 1 }),
          plugin("Newer", { installedAt: 2, catalogId: "newer-catalog" }),
          plugin("Missing", { installed: false }),
        ],
      }),
    },
  });
  await until(() =>
    expect(texts(".sidebar-customize__plugins .nav-item__text")).toEqual([
      "Newer",
      "Older",
      "Bundled",
    ]),
  );
  const links = [...content.querySelectorAll<HTMLAnchorElement>(".sidebar-customize__plugins a")];
  links[0]?.click();
  expect(onNavigate).toHaveBeenLastCalledWith("plugins", {
    pathname: links[0]?.getAttribute("href"),
  });
  links[1]?.click();
  expect(onNavigate).toHaveBeenLastCalledWith("plugin-settings", {
    pathname: links[1]?.getAttribute("href"),
  });
});

it("shows only the pages that the shell has, and no plugins without the method", async () => {
  const { all, texts } = await startView(SidebarCustomize, {
    inputs: { enabledRouteIds: ["plugins", "templates"] },
  });
  expect(texts(".sidebar-customize > a .nav-item__text")).toEqual(["Plugins", "Templates"]);
  expect(all(".sidebar-customize__plugins")).toEqual([]);
});
