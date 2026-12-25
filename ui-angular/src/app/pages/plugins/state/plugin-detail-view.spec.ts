import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitForSettled } from "../../agents/state/testing/page-root";
import { openPluginPage } from "../detail/testing/mount-plugin-view";
import {
  createDiscoveryDetail,
  createInspectResult,
  createPlugin,
  createResult,
} from "./testing/plugin-fixtures";

beforeEach(() => i18n.setLocale("en"));

const catalog = {
  "plugins.catalog.browse": () => ({ items: [] }),
  "plugins.catalog.categories": () => ({ categories: [] }),
};

describe("addresses of the page of one plugin", () => {
  it("leads from the settings back to the plugin, and from there to the list", async () => {
    const { detail, page } = openPluginPage({ url: "/settings/plugins/workboard?view=settings" });
    await waitForSettled(() => expect(page.read().detail?.pluginId).toBe("workboard"));
    expect(page.read().installedDetailTab).toBe("configuration");
    expect(detail.backHref()).toBe("/settings/plugins/workboard");
    page.setRoute(undefined, "settings");
    const plain = openPluginPage({ url: "/settings/plugins/workboard" });
    await waitForSettled(() => expect(plain.page.read().detail?.pluginId).toBe("workboard"));
    expect(plain.detail.backHref()).toBe("/settings/plugins");
    expect(plain.detail.settingsHref()).toBe("/settings/plugins/workboard?view=settings");
  });

  it("returns to the hub when the settings were opened from there", async () => {
    const { detail, page } = openPluginPage({ url: "/settings/plugins/workboard?from=plugins" });
    await waitForSettled(() => expect(page.read().detail?.pluginId).toBe("workboard"));
    expect(detail.backHref()).toBe("/plugins");
  });
});

describe("the skills of a plugin", () => {
  const skill = { name: "plan", description: "Plans the week." };

  it("come from the files of an installed plugin", async () => {
    const inspection = createInspectResult();
    const { detail, page } = openPluginPage({
      url: "/settings/plugins/workboard",
      answers: {
        "plugins.inspect": () => ({
          ...inspection,
          components: { ...inspection.components, skills: ["plan"], skillDetails: [skill] },
        }),
      },
    });
    await waitForSettled(() => expect(detail.skills()).toEqual([skill]));
    const open = vi.spyOn(page.skillPreview, "open").mockResolvedValue(undefined);
    detail.openSkill(skill);
    expect(open).toHaveBeenCalledExactlyOnceWith(
      { source: "installed", pluginId: "workboard", skillName: "plan" },
      { description: skill.description, publisher: undefined },
    );
  });

  it("come from the catalog before the plugin is installed", async () => {
    const plugin = createPlugin({ id: "other", installed: false, state: "not-installed" });
    const entry = createDiscoveryDetail(plugin);
    entry.plugin.catalog.latestVersion = "1.2.0";
    entry.detail.skills = [skill];
    const { detail, page } = openPluginPage({
      url: "/plugins/ch_other",
      surface: "discovery",
      list: createResult(plugin),
      answers: { ...catalog, "plugins.catalog.get": () => entry },
    });
    await waitForSettled(() => expect(detail.skills()).toEqual([skill]));
    const open = vi.spyOn(page.skillPreview, "open").mockResolvedValue(undefined);
    detail.openSkill(skill);
    expect(open.mock.lastCall?.[0]).toEqual({
      source: "catalog",
      catalogId: "catalog:other",
      version: "1.2.0",
      skillName: "plan",
    });
  });
});

it("offers to install only what the catalog can install, and not without permission", async () => {
  const plugin = createPlugin({
    id: "other",
    installed: false,
    state: "not-installed",
    install: { source: "clawhub", packageName: "other" },
  });
  const open = (scopes?: string[]) =>
    openPluginPage({
      url: "/plugins/ch_other",
      surface: "discovery",
      list: createResult(plugin),
      answers: { ...catalog, "plugins.catalog.get": () => createDiscoveryDetail(plugin) },
      ...(scopes ? { scopes } : {}),
    });
  const allowed = open();
  await waitForSettled(() => expect(allowed.detail.install.allowed()).toBe(true));
  expect(allowed.detail.install.blockedReason()).toBeNull();
  const reader = open(["operator.read"]);
  await waitForSettled(() => expect(reader.page.read().catalogDetail?.result).toBeTruthy());
  expect(reader.detail.install.allowed()).toBe(false);
  expect(reader.detail.install.blockedReason()).toBeTruthy();
});
