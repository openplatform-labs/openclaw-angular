import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type {
  PluginCatalogItem,
  PluginDiscoveryDetailResult,
  PluginsInspectResult,
} from "@ui/lib/plugins/index.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  createDiscoveryDetail,
  createInspectResult,
  createPlugin,
  createResult,
} from "../state/testing/plugin-fixtures";
import { PluginInstalledDetail } from "./installed-detail";
import { PluginPreviews } from "./previews";
import { drawPluginView, openPluginPage } from "./testing/mount-plugin-view";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

const running = (overrides: Partial<PluginCatalogItem> = {}) =>
  createPlugin({ enabled: true, state: "enabled", ...overrides });

/** The page of an installed plugin, with the behaviour of settings-lifecycle.test.tsx. */
async function mount(
  options: Partial<Parameters<typeof openPluginPage>[0]> & {
    plugin?: PluginCatalogItem;
    inspection?: Partial<PluginsInspectResult>;
    catalog?: PluginDiscoveryDetailResult;
    inspect?: () => unknown;
  } = {},
) {
  const { answers, catalog, inspection, plugin = running(), ...rest } = options;
  const opened = openPluginPage({
    url: "/settings/plugins/workboard",
    list: createResult(plugin),
    ...rest,
    answers: {
      "plugins.inspect":
        options.inspect ?? (() => ({ ...createInspectResult(inspection), catalog })),
      ...answers,
    },
  });
  const { host } = drawPluginView(PluginInstalledDetail, opened);
  if (rest.connected !== false) {
    await waitForSettled(() => {
      expect(opened.page.read().result).toBeTruthy();
      expect(opened.page.inspectionRead.state().pending).toBe(false);
    });
  }
  return {
    ...opened,
    host,
    query: <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector),
    all: <T extends Element = HTMLElement>(selector: string) => [
      ...host.querySelectorAll<T>(selector),
    ],
    named: (name: string) => host.querySelector<HTMLElement>(`[aria-label="${name}"]`),
  };
}

describe("the overview of an installed plugin", () => {
  it("shows the capabilities that it declares, also without a catalog", async () => {
    const page = await mount({
      inspection: {
        declared: {
          ...createInspectResult().declared,
          tools: ["speech_status"],
          contracts: ["speechProviders: local-speech", "videoGenerationProviders: sibling-video"],
        },
        overview: {
          capabilities: {
            providers: [],
            channels: [],
            contracts: { speechProviders: ["local-speech", "local-speech-alias"] },
            ui: ["page"],
          },
        },
      },
    });
    expect(page.all(".plugin-capabilities h2").map((heading) => heading.textContent)).toEqual([
      "Capabilities",
      "Extensions",
      "Tools",
    ]);
    expect(page.host.textContent).toContain("Text to speech");
    expect(page.host.textContent).toContain("Pages");
    expect(page.host.textContent).not.toMatch(/speechProviders:|sibling-|Video generation/);
  });

  it("shows errors and warnings, but no notice about older APIs", async () => {
    const page = await mount({
      plugin: running({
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
      }),
    });
    page.page.setState({
      error: "Could not refresh plugins.",
      messages: { "plugin:workboard": { kind: "warning", text: "Plugin action needs attention." } },
    });
    flush();
    expect(page.host.textContent).not.toContain("Uses older OpenClaw APIs");
    expect(page.host.textContent).toContain("Plugin could not load.");
    expect(page.host.textContent).toContain("Could not refresh plugins.");
    expect(page.query("app-plugin-row-message")?.textContent).toContain(
      "Plugin action needs attention.",
    );
  });

  it("does not offer anything for a plugin that is not installed", async () => {
    const page = await mount({
      plugin: createPlugin({ installed: false, state: "not-installed" }),
    });
    expect(page.query("app-plugin-lifecycle")).toBeNull();
    expect(page.host.textContent).toContain("OpenClaw couldn’t find this plugin.");
    page.query(".plugins-settings-back")!.click();
    expect(page.context.navigate).toHaveBeenCalledOnce();
  });

  it("waits for a connection and for the list", async () => {
    const offline = await mount({ connected: false });
    expect(offline.host.textContent).toContain("Reconnect to inspect plugins.");
  });

  it("keeps the focus on the retry while the reason of a failed inspection changes", async () => {
    let reason = "Inspection unavailable";
    const inspect = vi.fn(() => {
      throw new Error(reason);
    });
    const page = await mount({ inspect });
    const retry = () => page.query("app-plugin-retry-error app-retry-action")!;
    expect(page.query("app-plugin-retry-error")!.textContent).toContain(reason);
    const before = retry();
    const button = before.querySelector<HTMLElement>("button, cds-button")!;
    button.focus();
    reason = "Inspection still unavailable";
    const reads = inspect.mock.calls.length;
    button.click();
    await waitForSettled(() =>
      expect(page.query("app-plugin-retry-error")!.textContent).toContain(reason),
    );
    expect(inspect.mock.calls.length).toBe(reads + 1);
  });

  it("opens a chat with an example, and says why it cannot", async () => {
    const catalog = createDiscoveryDetail(running());
    catalog.detail.recommendedPrompts = ["Show my board"];
    const page = await mount({ catalog, methods: ["sessions.create"] });
    const select = vi.spyOn(page.page.recommendedPrompts, "select").mockResolvedValue();
    const prompt = page.query(".plugin-recommended-prompts__prompt")!;
    expect(prompt.textContent).toContain("Show my board");
    prompt.click();
    expect(select).toHaveBeenCalledExactlyOnceWith("Show my board");
    expect(page.all(".art > span")).toHaveLength(3);
    expect(page.query(".art")!.getAttribute("aria-hidden")).toBe("true");
    TestBed.resetTestingModule();

    const blocked = await mount({
      catalog,
      methods: ["sessions.create"],
      scopes: ["operator.read"],
    });
    const refused = vi.spyOn(blocked.page.recommendedPrompts, "select");
    const choice = blocked.query(".plugin-recommended-prompts__prompt")!;
    expect(choice.getAttribute("aria-disabled")).toBe("true");
    choice.click();
    expect(refused).not.toHaveBeenCalled();
  });

  it("leads to the accounts and keys of the plugin", async () => {
    const page = await mount({
      methods: ["mcp.authLogin", "mcp.authLogout"],
      inspection: {
        mcpAuth: [
          { serverName: "calendar", state: "authorized" },
          { serverName: "mail", state: "requires-authorization" },
        ],
        credentials: [
          {
            path: ["plugins", "entries", "workboard", "config", "key"],
            label: "Search key",
            envVars: ["SEARCH_KEY", "OTHER_KEY"],
            status: "missing",
          },
        ],
      },
    });
    const toggle = vi.spyOn(page.view, "toggleAccount").mockReturnValue(undefined);
    expect(page.all(".plugin-capabilities h2").map((heading) => heading.textContent)).toEqual([
      "Accounts",
      "Credentials",
    ]);
    page.named("Sign out of calendar")!.click();
    expect(toggle).toHaveBeenLastCalledWith("calendar");
    page.query('app-plugin-connection-action [aria-label="Sign in to mail"]')!.click();
    expect(toggle).toHaveBeenLastCalledWith("mail");
    expect(page.host.textContent).toContain("SEARCH_KEY / OTHER_KEY");
    page.named("Configure Search key")!.click();
    flush();
    expect(page.query("openclaw-plugin-settings-editor")).not.toBeNull();
  });

  it("blocks a tool with its switch, which moves when the rule is saved", async () => {
    const page = await mount({
      inspection: {
        declared: { ...createInspectResult().declared, tools: ["board_add"] },
      },
      config: { tools: { deny: [] } },
    });
    await waitForSettled(() => expect(page.query("app-plugin-tool-row app-switch")).not.toBeNull());
    const allow = vi.spyOn(page.view.tools, "allow").mockResolvedValue(true);
    const toggle = page.query("app-plugin-tool-row cds-toggle")!;
    toggle.shadowRoot!.querySelector<HTMLElement>('[role="switch"]')!.click();
    await waitForSettled(() => expect(allow).toHaveBeenCalledExactlyOnceWith("board_add", false));
    expect(toggle).toMatchObject({ toggled: true });
  });

  it.each(["single", "several", "unavailable"] as const)(
    "shows one server as the plugin itself, and not otherwise (%s)",
    async (scenario) => {
      onTestFinished(installDialogPolyfill());
      const catalog = createDiscoveryDetail(running());
      catalog.detail.mcpServers = ["workspace"];
      catalog.detail.mcpServerDetails = [
        { name: "workspace", setup: "Connect the workspace account." },
      ];
      const inspection = createInspectResult();
      inspection.components!.mcpServers = ["workspace"];
      inspection.declared.mcpServers = ["workspace"];
      if (scenario === "several") {
        inspection.components!.mcpServers.push("other");
        inspection.declared.mcpServers.push("other");
      } else if (scenario === "unavailable") {
        inspection.components!.unavailable.mcpServers.push("other");
      }
      const page = await mount({
        plugin: running({ description: "Manage workspace records." }),
        inspection,
        catalog,
      });
      const { host } = drawPluginView(PluginPreviews, page, { preview: page.page.skillPreview });
      const row = page.query<HTMLButtonElement>(".plugin-capabilities button.settings-row")!;
      const title = scenario === "single" ? "Workboard" : "workspace";
      expect(row.textContent).toContain(title);
      expect(page.host.textContent).not.toContain("Connect the workspace account.");
      row.click();
      flush();
      const dialog = host.querySelector("dialog")!;
      expect(dialog.getAttribute("aria-label")).toBe(title);
      expect(dialog.textContent).toContain("Connect the workspace account.");
      expect(dialog.textContent?.includes("Manage workspace records.")).toBe(scenario === "single");
    },
  );
});

it("says that an app has no connection details, also under another name", () => {
  onTestFinished(installDialogPolyfill());
  const page = openPluginPage({ url: "/settings/plugins/workboard" });
  const preview = page.page.skillPreview;
  const { host } = drawPluginView(PluginPreviews, page, { preview });
  preview.openMcpServer({ name: "workspace", app: { name: "Workboard" } });
  flush();
  const dialog = host.querySelector("dialog")!;
  expect(dialog.textContent).toContain("workspace");
  expect(dialog.textContent).toContain("Connection details are not included");
});

describe("the dialog of a skill", () => {
  const params = { source: "installed", pluginId: "workboard", skillName: "guide" } as const;
  const file = {
    name: "guide",
    rootPath: "skills/guide",
    entryPath: "SKILL.md",
    directories: [],
    inventoryComplete: true,
    files: [{ path: "SKILL.md", sizeBytes: 18, status: "ready", content: "First skill." }],
  };

  async function open(read: () => unknown) {
    onTestFinished(installDialogPolyfill());
    const page = openPluginPage({
      url: "/settings/plugins/workboard",
      answers: { "plugins.skills.read": read },
    });
    const preview = page.page.skillPreview;
    const { host } = drawPluginView(PluginPreviews, page, { preview });
    void preview.open(params);
    flush();
    return { host, page, preview };
  }

  it("waits, shows the text and closes", async () => {
    const answer = Promise.withResolvers<unknown>();
    const { host, preview } = await open(() => answer.promise);
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
    answer.resolve(file);
    await waitForSettled(() => expect(host.textContent).toContain("First skill."));
    host.querySelector<HTMLElement>('[aria-label="Close"]')!.click();
    flush();
    expect(preview.read().skill).toBeNull();
    expect(host.querySelector("openclaw-modal-dialog")).toBeNull();
  });

  it("reads again after a failure, and not when the file is too large", async () => {
    const read = vi.fn<() => unknown>(() => {
      throw new Error("Read failed");
    });
    const { host, preview } = await open(read);
    await waitForSettled(() => expect(host.textContent).toContain("Read failed"));
    read.mockReturnValue(file);
    host.querySelector<HTMLElement>("openclaw-modal-actions app-retry-action *")!.click();
    await waitForSettled(() => expect(host.textContent).toContain("First skill."));
    read.mockReturnValue({
      ...file,
      files: [{ path: "SKILL.md", sizeBytes: 9_000_000, status: "too-large" }],
    });
    await preview.open(params);
    flush();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector("openclaw-modal-actions")).toBeNull();
  });
});
