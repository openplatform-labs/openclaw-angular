import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { CUSTODIAN_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { createPageFixture } from "../../agents/state/testing/page-fixture";
import {
  currentPluginHelpReference,
  takePluginHelpDraft,
} from "@ui/pages/custodian/plugin-help.ts";
import { createPluginHelp } from "./plugin-help";
import { createDiscoveryDetail, createPlugin, createResult } from "./testing/plugin-fixtures";
import type { PluginSettingsField } from "./settings-types";

async function createHelp(path: string) {
  const fixture = await createPageFixture({ path, methods: ["openclaw.chat"] });
  const { value: help, close } = fixture.open(() => createPluginHelp(fixture.context));
  onTestFinished(() => fixture.dispose());
  return { context: fixture.context, help, dispose: close };
}
const installedModel = (
  id: string,
): Parameters<ReturnType<typeof createPluginHelp>["update"]>[0] => ({
  connected: true,
  result: createResult(createPlugin({ id, name: id })),
  detail: { pluginId: id },
  catalogDetail: null,
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
  vi.restoreAllMocks();
});

it.each(["plugin", "disconnect"])(
  "ignores a retained setting action after its %s changes",
  async (change) => {
    const { context, help, dispose } = await createHelp("/settings/plugins/first");
    help.update(installedModel("first"));
    const ask = help.ask;
    if (change === "plugin") {
      help.update(installedModel("second"));
    } else {
      dispose();
    }
    const toggled = vi.fn();
    window.addEventListener(CUSTODIAN_PANEL_TOGGLE_EVENT, toggled);
    onTestFinished(() => window.removeEventListener(CUSTODIAN_PANEL_TOGGLE_EVENT, toggled));
    await ask();
    expect(toggled).not.toHaveBeenCalled();
    expect(takePluginHelpDraft(context)).toBe("");
  },
);

it.each<[string, string, Record<string, string[]> | undefined]>([
  ["local-tool", "Local tool", undefined],
  ["video-plugin", "Video provider", { videoGenerationProviders: ["video"] }],
  ["workboard", "Workboard", { tools: ["known_tool"] }],
])(
  "publishes the catalog identity and bounded declarations for %s",
  async (id, name, contracts) => {
    const { context, help } = await createHelp(`/plugins/${id}`);
    const local = !contracts;
    const install = Boolean(contracts?.tools);
    const catalog = createDiscoveryDetail(createPlugin({ id, name }));
    catalog.plugin.id = "catalog-workboard";
    catalog.plugin.local.pluginId = local ? id : undefined;
    catalog.detail = {
      ...catalog.detail,
      origin: local ? "local" : "clawhub",
      packageName: local ? undefined : id,
      contracts,
      configuration: [{ name: "credential", required: true, sensitive: true }],
      readme: "Do not inject this document.",
    };
    const model = {
      connected: true,
      result: createResult([]),
      detail: null,
      catalogDetail: { result: catalog },
    };
    help.update(model);
    const reference = currentPluginHelpReference(context);
    expect(reference).toMatchObject({ id, name, installed: false });
    expect(reference?.declared?.contracts).toEqual(
      contracts ? (install ? [] : ["videoGenerationProviders: video"]) : undefined,
    );
    expect(reference?.declared?.tools).toEqual(install ? ["known_tool"] : undefined);
    expect(JSON.stringify(reference)).not.toMatch(/credential|Do not inject/);
    if (install) {
      help.update({
        ...model,
        result: createResult(createPlugin({ id, name, catalogId: "catalog-workboard" })),
        detail: { pluginId: id, inspection: null },
      });
      expect(currentPluginHelpReference(context)).toMatchObject({
        id,
        installed: true,
        declared: { tools: ["known_tool"] },
      });
    }
  },
);

it.each<[string[], string, boolean | string[], string, boolean]>([
  [["hooks", "allowPromptModification"], "Modify prompts", true, "true", false],
  [["llm", "allowedModels"], "Allowed models", ["synthetic-sensitive-value"], "<redacted>", true],
])(
  "keeps host setting paths intact and redacts sensitive Ask values: %s",
  async (suffix, label, value, expected, sensitive) => {
    const path = ["plugins", "entries", "workboard", ...suffix];
    const { context, help } = await createHelp("/settings/plugins/workboard");
    help.update(installedModel("workboard"));
    await help.ask({
      path,
      label,
      value,
      schema: {},
      hints: sensitive ? { [path.join(".")]: { sensitive: true } } : {},
    } as PluginSettingsField);
    expect(currentPluginHelpReference(context)?.setting?.path).toEqual(path);
    const draft = takePluginHelpDraft(context);
    expect(draft).toBe(`Explain ${label}\n\nCurrent value: ${expected}`);
  },
);
