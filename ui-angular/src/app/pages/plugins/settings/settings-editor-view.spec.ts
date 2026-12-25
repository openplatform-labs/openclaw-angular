import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { JsonSchema } from "@ui/lib/config-form-utils.ts";
import type { PluginsInspectResult } from "@ui/lib/plugins/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { PluginInstalledDetail } from "../detail/installed-detail";
import { drawPluginView, openPluginPage } from "../detail/testing/mount-plugin-view";
import { createInspectResult, createPlugin, createResult } from "../state/testing/plugin-fixtures";
import { PluginAdvancedSettings } from "./advanced-settings";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
Element.prototype.scrollIntoView ??= () => undefined;

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

const prefix = "plugins.entries.workboard.config";
const configPath = ["plugins", "entries", "workboard", "config"];
const object = (properties: Record<string, JsonSchema>, extra: JsonSchema = {}): JsonSchema => ({
  type: "object",
  additionalProperties: false,
  properties,
  ...extra,
});
const rootSchema = (entry: Record<string, JsonSchema>) =>
  object({ plugins: object({ entries: object({ workboard: object(entry) }) }) });

type Checkbox = HTMLElement & { checked: boolean; disabled: boolean };

/** The settings page of a plugin, with the behaviour of settings-editor.browser.test.tsx. */
async function mountSettings(options: {
  properties?: Record<string, JsonSchema>;
  schema?: JsonSchema;
  hooks?: JsonSchema;
  value?: Record<string, unknown> | null;
  hints?: Record<string, unknown>;
  scopes?: string[];
  inspection?: Partial<PluginsInspectResult>;
  inspect?: () => unknown;
  ask?: () => Promise<void>;
}) {
  const { value = {} } = options;
  const entry = value === null ? {} : { config: value };
  const opened = openPluginPage({
    url: "/settings/plugins/workboard?view=settings",
    list: createResult(createPlugin({ enabled: true, state: "enabled" })),
    answers: {
      "plugins.inspect": options.inspect ?? (() => createInspectResult(options.inspection)),
    },
    config: { plugins: { entries: { workboard: entry } } },
    schema: rootSchema({
      config: options.schema ?? object(options.properties ?? {}),
      ...(options.hooks ? { hooks: options.hooks } : {}),
    }),
    hints: options.hints,
    scopes: options.scopes,
  });
  const { ask } = options;
  const { host } = drawPluginView(PluginInstalledDetail, {
    ...opened,
    detail: ask ? { ...opened.detail, ask: signal(ask).asReadonly() } : opened.detail,
  });
  await waitForSettled(() => {
    expect(opened.page.read().result).toBeTruthy();
    expect(opened.page.inspectionRead.state().pending).toBe(false);
  });
  const query = <T extends Element = HTMLElement>(selector: string) =>
    host.querySelector<T>(selector);
  return {
    ...opened,
    host,
    query,
    all: (selector: string) => [...host.querySelectorAll<HTMLElement>(selector)],
    patch: vi.mocked(opened.context.runtimeConfig.patchForm),
    remove: vi.mocked(opened.context.runtimeConfig.removeFormValue),
    row: (setting: string) => query(`[data-setting="${setting}"]`)!,
    settings: () =>
      [...host.querySelectorAll("[data-setting]")].map((row) => row.getAttribute("data-setting")),
    input: (label: string) => query<HTMLInputElement>(`input[aria-label="${label}"]`)!,
    search(text: string) {
      opened.view.settings.setQuery(text);
      flush();
    },
    edit(label: string, text: string) {
      const input = query<HTMLInputElement>(`input[aria-label="${label}"]`)!;
      input.focus();
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      flush();
      input.blur();
      flush();
    },
    async menu(row: Element) {
      row.querySelector<HTMLButtonElement>("button[aria-haspopup='menu']")!.click();
      await waitForSettled(() => expect(items(row).length).toBeGreaterThan(0));
      return items(row);
    },
  };
}
const items = (row: Element) => [...row.querySelectorAll<HTMLElement>('[role="menuitem"]')];
const checkbox = (row: Element) => row.querySelector<Checkbox>("cds-checkbox")!;

const grouped = {
  properties: {
    enabled: { type: "boolean", title: "Enabled", default: false },
    path: { type: "string", title: "Path", default: "original" },
    other: { type: "string", title: "Other text" },
  } satisfies Record<string, JsonSchema>,
  value: { enabled: true },
  hints: {
    [prefix]: {
      groups: [
        { id: "storage", title: "Data storage", order: 1, properties: ["path"] },
        { id: "capture", title: "Capture", order: 2, properties: ["enabled"] },
      ],
    },
    [`${prefix}.enabled`]: { help: "Capture messages for this plugin." },
  },
};

describe("the settings of a plugin", () => {
  it("lists the groups, goes to one and keeps every setting on the page", async () => {
    const page = await mountSettings(grouped);
    const links = page.all(".plugin-editor__nav a");
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      "Data storage",
      "Capture",
      "Other",
    ]);
    const target = document.getElementById(links[1]!.getAttribute("href")!.slice(1))!;
    const scroll = vi.spyOn(target, "scrollIntoView");
    links[1]!.click();
    expect(scroll).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(target);
    expect(page.settings()).toEqual(["path", "enabled", "other"]);
    expect(page.query('[aria-current="page"]')?.textContent?.trim()).toBe("Settings");
    expect(page.host.textContent).not.toContain(prefix);
  });

  it("goes back to the plugin", async () => {
    const page = await mountSettings(grouped);
    const back = page.query(".plugins-settings-breadcrumb__parent")!;
    expect(back.textContent).toContain("Workboard");
    back.click();
    expect(page.context.navigate).toHaveBeenCalledOnce();
    expect(page.page.read().installedDetailTab).not.toBe("configuration");
  });

  it("has no table of contents without groups", async () => {
    const page = await mountSettings({ ...grouped, hints: {} });
    expect(page.query(".plugin-editor__nav")).toBeNull();
    expect(page.query(".plugin-editor h2")).toBeNull();
    expect(page.settings()).toEqual(["enabled", "other", "path"]);
  });

  it("switches a setting by its row once, and not by a selection or its menu", async () => {
    const page = await mountSettings(grouped);
    const row = page.row("enabled");
    const selection = vi.spyOn(globalThis, "getSelection");
    // SAFETY: the row only reads the selected text.
    selection.mockReturnValue({ toString: () => "Enabled" } as Selection);
    row.click();
    expect(page.patch).not.toHaveBeenCalled();
    selection.mockReturnValue(null);
    await page.menu(row);
    row.querySelector<HTMLElement>('[role="menu"]')!.click();
    expect(page.patch).not.toHaveBeenCalled();
    row.click();
    expect(page.patch).toHaveBeenCalledExactlyOnceWith([...configPath, "enabled"], false);
  });

  it("switches a setting by its checkbox and tells its help to a screen reader", async () => {
    const page = await mountSettings(grouped);
    const row = page.row("enabled");
    const box = checkbox(row);
    expect(box.checked).toBe(true);
    const help = row.querySelector(".plugin-editor__copy p")!;
    expect(help.textContent).toBe("Capture messages for this plugin.");
    box.checked = false;
    box.dispatchEvent(
      new CustomEvent("cds-checkbox-changed", { bubbles: true, detail: { checked: false } }),
    );
    expect(page.patch).toHaveBeenCalledExactlyOnceWith([...configPath, "enabled"], false);
  });

  it("saves a text when the focus leaves it, and nothing when it did not change", async () => {
    const page = await mountSettings(grouped);
    const input = page.input("Path");
    expect(input.value).toBe("original");
    input.focus();
    input.blur();
    expect(page.patch).not.toHaveBeenCalled();
    page.edit("Path", "changed");
    expect(page.patch).toHaveBeenCalledExactlyOnceWith([...configPath, "path"], "changed");
  });

  it("resets a setting that is set and asks the assistant about one", async () => {
    const ask = vi.fn(async () => undefined);
    const page = await mountSettings({ ...grouped, ask });
    const [reset, question] = await page.menu(page.row("enabled"));
    question!.click();
    expect(ask).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ path: [...configPath, "enabled"], value: true }),
    );
    expect(reset!.textContent).toContain("Reset");
    reset!.click();
    expect(page.remove).toHaveBeenCalledExactlyOnceWith([...configPath, "enabled"]);
    const [unset] = await page.menu(page.row("path"));
    expect(unset!.matches(':disabled, [aria-disabled="true"]')).toBe(true);
  });

  it("finds settings by name, group and help", async () => {
    const page = await mountSettings(grouped);
    page.search("data storage");
    expect(page.settings()).toEqual(["path"]);
    page.search("capture messages");
    expect(page.settings()).toEqual(["enabled"]);
    page.search("does-not-match");
    expect(page.settings()).toEqual([]);
    expect(page.host.textContent).toContain("No settings match your search.");
    page.search("");
    expect(page.settings()).toHaveLength(3);
  });

  it("shows entries under names of the user", async () => {
    const page = await mountSettings({
      schema: { type: "object", properties: {}, additionalProperties: { type: "string" } },
      value: { alpha: "first", beta: "second" },
    });
    page.search("alpha");
    expect(page.input("Key: alpha")).not.toBeNull();
    expect(page.input("Key: beta")).toBeNull();
  });

  it("keeps a draft of required settings until all of them are valid", async () => {
    const page = await mountSettings({
      schema: object(
        {
          host: { type: "string", title: "Host", minLength: 1 },
          port: { type: "integer", title: "Port", minimum: 1 },
        },
        { required: ["host", "port"] },
      ),
      value: null,
    });
    page.edit("Host", "gateway.local");
    expect(page.patch).not.toHaveBeenCalled();
    page.configure({});
    expect(page.input("Host").value).toBe("gateway.local");
    const save = vi.spyOn(page.page.settings, "patch").mockReturnValue(false);
    page.edit("Port", "18789");
    const complete = { host: "gateway.local", port: 18789 };
    expect(save).toHaveBeenCalledExactlyOnceWith(configPath, complete);
    expect(page.query('.plugin-editor__error[role="alert"]')?.textContent).toContain(
      "draft is still here",
    );
    expect(page.input("Host").value).toBe("gateway.local");
  });
});

describe("what a plugin may do in the host", () => {
  const hooks = object({ allowPromptModification: { type: "boolean" } });
  const path = ["plugins", "entries", "workboard", "hooks", "allowPromptModification"];

  it("shows what applies while nothing is set, and changes it", async () => {
    const page = await mountSettings({ hooks });
    const row = page.row("hooks.allowPromptModification");
    expect(row.textContent).toContain("Only allow this for plugins you trust.");
    expect(checkbox(row).checked).toBe(true);
    const [reset] = await page.menu(row);
    expect(reset!.matches(':disabled, [aria-disabled="true"]')).toBe(true);
    row.click();
    expect(page.patch).toHaveBeenCalledExactlyOnceWith(path, false);
  });

  it("keeps a failed inspection apart from the settings that are known", async () => {
    const page = await mountSettings({
      hooks,
      properties: { label: { type: "string", title: "Workspace label" } },
      value: { label: "Planning" },
      inspect: () => {
        throw new Error("Plugin inspection unavailable");
      },
    });
    const alerts = () => page.all("app-plugin-retry-error");
    await waitForSettled(() =>
      expect(alerts().map((alert) => alert.textContent)).toEqual([
        expect.stringContaining("Plugin inspection unavailable"),
      ]),
    );
    expect(page.input("Workspace label")).toMatchObject({ value: "Planning", disabled: false });
    expect(page.settings()).toEqual(["label"]);
    const reads = () => page.request.mock.calls.filter(([method]) => method === "plugins.inspect");
    const before = reads().length;
    alerts()[0]!.querySelector<HTMLElement>("app-retry-action *")!.click();
    await waitForSettled(() => expect(reads()).toHaveLength(before + 1));
  });

  it("calls the settings empty only when the permissions are known", async () => {
    const known = await mountSettings({ properties: {} });
    expect(known.host.textContent).toContain("This plugin has no configurable settings.");
    const unknown = await mountSettings({
      properties: {},
      inspect: () => {
        throw new Error("Inspection unavailable");
      },
    });
    expect(unknown.host.textContent).not.toContain("This plugin has no configurable settings.");
  });

  it("shows the settings to administrators only", async () => {
    const page = await mountSettings({ ...grouped, scopes: ["operator.read"] });
    expect(page.query("openclaw-plugin-settings-editor")).toBeNull();
    expect(page.host.textContent).toContain("These settings require Gateway admin access.");
  });
});

describe("the settings of all plugins", () => {
  const schema = object({
    plugins: object({
      enabled: { type: "boolean", title: "Plugins enabled" },
      entries: object({}),
    }),
  });
  const mountAdvanced = (options: Partial<Parameters<typeof openPluginPage>[0]> = {}) => {
    const opened = openPluginPage({
      url: "/settings/plugins?tab=advanced",
      config: { plugins: { enabled: true } },
      schema,
      ...options,
    });
    return { ...opened, ...drawPluginView(PluginAdvancedSettings, opened) };
  };

  it("draws them from the schema and reads them again", async () => {
    const { context, host } = mountAdvanced();
    expect(host.id).toBe("plugin-settings-advanced");
    expect(host.textContent).toContain("Plugins enabled");
    const discard = vi.fn(async () => true);
    Object.assign(context.runtimeConfig, { discardDraft: discard });
    host.querySelector<HTMLElement>("app-refresh-button *")!.click();
    expect(discard).toHaveBeenCalledExactlyOnceWith({ reloadOnly: true });
  });

  it("needs an administrator, a connection and a schema", () => {
    expect(mountAdvanced({ scopes: ["operator.read"] }).host.textContent).toContain(
      "These settings require Gateway admin access.",
    );
    expect(mountAdvanced({ schema: object({}) }).host.textContent).toContain(
      "it doesn’t know which fields to display",
    );
    expect(
      mountAdvanced({ connected: false, config: undefined, schema: undefined }).host.textContent,
    ).toContain("Reconnect to inspect plugins.");
  });

  it("repeats a failed read as a read", async () => {
    const page = mountAdvanced({ schema: undefined });
    page.configure({ lastError: "Schema unavailable" });
    const alert = page.host.querySelector("app-plugin-retry-error")!;
    expect(alert.textContent).toContain("Schema unavailable");
    alert.querySelector<HTMLElement>("app-retry-action *")!.click();
    expect(page.context.runtimeConfig.refresh).toHaveBeenCalledOnce();
    expect(page.context.runtimeConfig.retry).not.toHaveBeenCalled();
  });
});
