import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { waitForSettled } from "../../agents/state/testing/page-root";
import { drawPluginView, openPluginPage } from "../detail/testing/mount-plugin-view";
import { createPlugin, createResult } from "../state/testing/plugin-fixtures";
import { PluginSettingsInventory } from "./settings-inventory";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(() => i18n.setLocale("en"));

const calendar = createPlugin({
  id: "calendar",
  name: "Calendar",
  description: "Meetings and rooms.",
  enabled: true,
  state: "enabled",
  error: "Plugin could not load.",
  compatibilityNotices: [
    {
      code: "deprecated-sdk-api",
      severity: "info",
      message: "Uses older OpenClaw APIs.",
      migrationGuideUrl: "https://docs.openclaw.ai/plugins/sdk-migration",
      apis: [],
    },
  ],
});
const available = createPlugin({
  id: "other",
  name: "Other",
  installed: false,
  state: "not-installed",
});

function open(options: Partial<Parameters<typeof openPluginPage>[0]> = {}) {
  const test = openPluginPage({
    url: "/settings/plugins",
    list: createResult([createPlugin(), calendar, available]),
    ...options,
  });
  const { host } = drawPluginView(PluginSettingsInventory, test);
  return {
    ...test,
    host,
    rows: () => [...host.querySelectorAll<HTMLElement>("article")],
    ids: () => [...host.querySelectorAll("article")].map(({ id }) => id),
    loaded: () => waitForSettled(() => expect(host.querySelector("article")).not.toBeNull()),
  };
}

describe("installed plugins", () => {
  it("lists them by name, each with its state and its notices", async () => {
    const view = open();
    await view.loaded();
    expect(view.ids()).toEqual(["plugins.entries.calendar", "plugins.entries.workboard"]);
    const [first, second] = view.rows();
    expect(first!.textContent).toContain("Meetings and rooms.");
    expect(first!.textContent).toContain("Enabled");
    expect(first!.querySelector("app-plugin-compatibility-notices")?.textContent).toContain("API");
    expect(second!.textContent).toContain("Disabled");
    expect(second!.querySelector("app-plugin-compatibility-notices")?.textContent).toBe("");
  });

  it("opens the settings from anywhere in a row, and follows links inside it", async () => {
    const view = open();
    await view.loaded();
    const [row] = view.rows();
    const link = row!.querySelector("a.plugins-settings-row__link")!;
    expect(link.getAttribute("href")).toBe("/settings/plugins/calendar");
    row!.querySelector<HTMLElement>("app-plugin-state-word")!.click();
    expect(view.context.navigate).toHaveBeenCalledOnce();
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(view.context.navigate).toHaveBeenCalledTimes(2);
    const guide = row!.querySelector<HTMLElement>(
      "app-plugin-compatibility-notices :is(a, cds-link)",
    );
    guide!.addEventListener("click", (event) => event.preventDefault());
    guide!.click();
    expect(view.context.navigate).toHaveBeenCalledTimes(2);
  });

  it("searches names and descriptions", async () => {
    const view = open();
    await view.loaded();
    view.view.installed.setQuery("ROOMS");
    await waitForSettled(() => expect(view.ids()).toEqual(["plugins.entries.calendar"]));
    view.view.installed.setQuery("zzz");
    await waitForSettled(() => expect(view.ids()).toEqual([]));
    expect(view.host.querySelector("app-settings-empty")?.textContent).toContain(
      i18n.t("pluginsPage.noSettingsMatches"),
    );
  });

  it("draws a long list in steps", async () => {
    const plugins = Array.from({ length: 90 }, (_, index) =>
      createPlugin({ id: `p${index}`, name: `Plugin ${String(index).padStart(2, "0")}` }),
    );
    const view = open({ list: createResult(plugins) });
    await view.loaded();
    await waitForSettled(() => expect(view.ids()).toHaveLength(90));
    expect(view.host.querySelector("app-settings-group")?.getAttribute("aria-busy")).toBe("false");
  });
});

describe("without a list", () => {
  it("asks to connect", async () => {
    const view = open({ connected: false });
    await waitForSettled(() =>
      expect(view.host.querySelector("app-settings-empty")?.textContent).toContain(
        i18n.t("pluginsPage.connectToManage"),
      ),
    );
  });

  it("shows that it loads, then why it failed, and tries again", async () => {
    let fail = (_error: Error) => {};
    let attempts = 0;
    const view = open({
      answers: {
        "plugins.list": () => {
          attempts += 1;
          return attempts === 1
            ? new Promise((_, reject) => (fail = reject))
            : createResult(createPlugin());
        },
      },
    });
    await waitForSettled(() =>
      expect(view.host.querySelector("app-settings-skeleton")).not.toBeNull(),
    );
    fail(new Error("Inventory unavailable"));
    await waitForSettled(() =>
      expect(view.host.querySelector('[role="alert"]')?.textContent).toContain(
        "Inventory unavailable",
      ),
    );
    view.host.querySelector<HTMLElement>('[role="alert"] :is(button, cds-button)')!.click();
    await view.loaded();
    expect(attempts).toBe(2);
  });

  it("keeps the rows beside a failed refresh", async () => {
    const list = vi.fn(async () => createResult(createPlugin()));
    const view = open({ answers: { "plugins.list": list } });
    await view.loaded();
    const [row] = view.rows();
    list.mockRejectedValueOnce(new Error("Refresh failed"));
    void view.page.refreshCatalog();
    await waitForSettled(() =>
      expect(view.host.querySelector('[role="alert"]')?.textContent).toContain("Refresh failed"),
    );
    expect(view.rows()).toEqual([row]);
  });
});
