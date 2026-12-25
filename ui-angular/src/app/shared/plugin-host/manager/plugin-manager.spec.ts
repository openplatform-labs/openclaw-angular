import type { PluginControlUiDiagnostic } from "@openclaw/gateway-protocol/schema/plugins";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { afterEach, expect, it, vi } from "vitest";
import { button, flush, waitFor } from "../../../chat/tools/cards/testing/settle";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { provideContext } from "../testing/plugin-host";
import { PluginManager } from "./plugin-manager";

afterEach(() => document.body.replaceChildren());

type Replacement = { key: string; pluginId: string; value: { surface: string; label: string } };

function mountManager(replacements: Replacement[] = [], inputs: Record<string, unknown> = {}) {
  const listeners = new Set<() => void>();
  let selected: string | null = null;
  const errors: PluginControlUiDiagnostic[] = [];
  const publish = () => {
    listeners.forEach((listener) => listener());
    flush();
  };
  const plugins = {
    hasPlugins: true,
    errors,
    canReload: true,
    registrations: () => replacements,
    selectedReplacement: () => replacements.find(({ key }) => key === selected),
    selectReplacement: vi.fn((_surface: string, key: string | null) => {
      selected = key;
      publish();
    }),
    reload: vi.fn<() => Promise<void>>(),
    refresh: vi.fn<() => Promise<void>>(),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const gateway = createApplicationGateway();
  provideContext({ plugins, gateway: gateway.gateway } as unknown as ApplicationContext);
  const view = mountView(PluginManager, { inventory: undefined, ...inputs });
  return {
    ...view,
    plugins,
    gateway,
    publish,
    listeners,
    fail: (next: PluginControlUiDiagnostic[]) => {
      plugins.errors = next;
      publish();
    },
    reload: () => button(view.host, t("pluginUi.reload")),
    retry: () => button(view.host, t("common.retry")),
    alert: () => view.host.querySelector("[role=alert]"),
  };
}

const composer = {
  key: "fixture/composer",
  pluginId: "fixture",
  value: { surface: "composer", label: "Fixture composer" },
};
const busy = (element: Element) => element.getAttribute("aria-busy") === "true";

it("chooses who draws a surface, and stores the default too", async () => {
  const { host, plugins, publish } = mountManager([composer]);
  await waitFor(() => expect(host.querySelector("cds-select-item")).not.toBeNull());
  const options = [...host.querySelectorAll("cds-select-item")].map((item) =>
    item.textContent?.trim(),
  );
  expect(options).toEqual([t("pluginUi.builtin"), "Fixture composer (fixture)"]);
  const select = host.querySelector("cds-select")!;
  const choose = (label: string) =>
    select.dispatchEvent(new CustomEvent("cds-select-selected", { detail: { value: label } }));
  const keep = button(host, t("pluginUi.keepViewFor", { surface: t("pluginUi.surface.composer") }));
  keep.click();
  expect(plugins.selectReplacement).toHaveBeenLastCalledWith("composer", null);
  choose("Fixture composer (fixture)");
  expect(plugins.selectReplacement).toHaveBeenLastCalledWith("composer", composer.key);
  publish();
  expect(select.value).toBe("Fixture composer (fixture)");
  plugins.selectReplacement.mockClear();
  keep.click();
  expect(plugins.selectReplacement).toHaveBeenLastCalledWith("composer", composer.key);
  choose(t("pluginUi.builtin"));
  expect(plugins.selectReplacement).toHaveBeenLastCalledWith("composer", null);
});

it("shows what went wrong with the code of a plugin", () => {
  const { host, fail, alert } = mountManager([], {
    inventory: [
      { id: "named", name: " Named plugin ", installed: true },
      { id: "absent", name: "Not installed", installed: false },
    ],
  });
  fail([
    { pluginId: "custom", message: "Disabled", code: "custom-plugin-ui-disabled" },
    { pluginId: "named", message: "Synthetic activation failure" },
    { pluginId: "absent", message: "No entry" },
  ]);
  const status = host.querySelector("[role=status]");
  expect(status?.textContent).toContain("custom");
  expect(status?.textContent).toContain("Disabled by the Gateway configuration");
  expect(host.querySelector("a")).toBeNull();
  const alerts = [...host.querySelectorAll("[role=alert]")].map((row) => row.textContent);
  expect(alerts[0]).toContain("Named plugin");
  expect(alerts[0]).toContain("named");
  expect(alerts[0]).toContain("Synthetic activation failure");
  expect(alerts[1]).toContain("absent");
  expect(alerts[1]).not.toContain("Not installed");
  fail([]);
  expect(alert()).toBeNull();
  expect(host.querySelector("[role=status]")).toBeNull();
});

it("draws nothing without plugins", () => {
  const { host, plugins, publish, unmount, listeners } = mountManager();
  expect(host.querySelector("app-settings-section")).not.toBeNull();
  plugins.hasPlugins = false;
  publish();
  expect(host.querySelector("app-settings-section")).toBeNull();
  unmount();
  expect(listeners.size).toBe(0);
});

it("reloads once at a time and shows its failure", async () => {
  const { plugins, reload, alert } = mountManager();
  const first = createDeferred();
  const second = createDeferred();
  plugins.reload.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const shown = reload();
  shown.click();
  shown.click();
  flush();
  expect(plugins.reload).toHaveBeenCalledOnce();
  expect(busy(shown)).toBe(true);
  first.reject(new Error("Synthetic reload failure"));
  await waitFor(() => expect(alert()?.textContent).toContain("Synthetic reload failure"));
  expect(busy(shown)).toBe(false);
  shown.click();
  flush();
  expect(alert()).toBeNull();
  second.resolve();
  await waitFor(() => expect(busy(shown)).toBe(false));
  expect(alert()).toBeNull();
  expect(reload()).toBe(shown);
});

it.each([
  [new Error("Catalog unavailable"), "Catalog unavailable"],
  [new TypeError("Cannot read properties of undefined"), "Request failed"],
])("shows why the list could not be read and tries again: %s", async (error, message) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { plugins, retry, reload, alert } = mountManager();
  const first = createDeferred();
  const second = createDeferred();
  const reloaded = createDeferred();
  plugins.refresh.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  plugins.reload.mockReturnValue(reloaded.promise);
  retry().click();
  retry().click();
  flush();
  expect(plugins.refresh).toHaveBeenCalledOnce();
  expect(busy(retry())).toBe(true);
  first.reject(error);
  await waitFor(() => expect(alert()?.textContent).toContain(message));
  expect(busy(retry())).toBe(false);
  retry().click();
  reload().click();
  flush();
  expect([busy(retry()), busy(reload())]).toEqual([true, true]);
  reloaded.resolve();
  await waitFor(() => expect(busy(reload())).toBe(false));
  expect(busy(retry())).toBe(true);
  second.resolve();
  await waitFor(() => expect(busy(retry())).toBe(false));
  expect(alert()).toBeNull();
});

it.each(["refresh", "reload"] as const)(
  "stops waiting for a %s when the connection changes",
  async (kind) => {
    const { plugins, gateway, alert, ...view } = mountManager();
    const old = createDeferred();
    plugins[kind].mockReturnValueOnce(old.promise).mockResolvedValueOnce(undefined);
    const shown = kind === "refresh" ? view.retry() : view.reload();
    shown.click();
    flush();
    expect(busy(shown)).toBe(true);
    Object.assign(gateway.gateway, { connectionRevision: 1 });
    gateway.publish(gateway.gateway.snapshot);
    flush();
    expect(busy(shown)).toBe(false);
    shown.click();
    expect(plugins[kind]).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(busy(shown)).toBe(false));
    old.reject(new Error("Retired catalog read"));
    await Promise.resolve();
    flush();
    expect(busy(shown)).toBe(false);
    expect(alert()).toBeNull();
  },
);
