import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { beginConfigRead, createInitialConfigState } from "@ui/lib/config/config-state-model.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPageInjector, gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import { eventually } from "../../agents/state/testing/page-fixture";
import { createConfigFailure, type ConfigFailureInput } from "./config-failure";
import { createInstalledPlugins, describePluginTools } from "./installed-plugins";
import {
  createAdvancedPluginSettings,
  createPluginSettingsEditor,
  effectiveSettingValue,
  resetSetting,
  type PluginSettingsInput,
} from "./settings-editor";
import { createInspectResult, createPlugin } from "./testing/plugin-fixtures";

beforeEach(() => i18n.setLocale("en"));

const entrySchema = {
  type: "object",
  properties: {
    config: {
      type: "object",
      additionalProperties: false,
      required: ["mode"],
      properties: {
        mode: { type: "string", default: "auto" },
        endpoint: { type: "string" },
        limit: { type: "number" },
      },
    },
    hooks: {
      type: "object",
      additionalProperties: false,
      properties: {
        allowPromptModification: { type: "boolean" },
        allowConversationAccess: { type: "boolean" },
      },
    },
  },
};
const schema = {
  type: "object",
  properties: {
    plugins: {
      type: "object",
      properties: {
        enabled: { type: "boolean" },
        entries: { type: "object", properties: { workboard: entrySchema } },
      },
    },
  },
};

function mountEditor(overrides: Partial<PluginSettingsInput> = {}) {
  const onPatch = vi.fn<PluginSettingsInput["onPatch"]>();
  const input = signal<PluginSettingsInput>({
    pluginId: "workboard",
    connected: true,
    canEdit: true,
    config: {
      configForm: { plugins: { entries: { workboard: { config: { mode: "fast", limit: 3 } } } } },
      configLoading: false,
      configSchema: schema,
      configSchemaLoading: false,
      configUiHints: {
        "plugins.entries.workboard.config": {
          groups: [{ id: "connection", title: "Connection", properties: ["endpoint"] }],
        },
      },
    },
    inspection: createInspectResult(),
    inspectionPending: false,
    onPatch,
    ...overrides,
  });
  const editor = runInInjectionContext(createPageInjector(), () =>
    createPluginSettingsEditor(input),
  );
  const field = (name: string) =>
    [
      ...editor.sections().flatMap((section) => section.fields),
      ...(editor.permissions()?.fields ?? []),
    ].find(({ path }) => path.at(-1) === name);
  return { editor, field, input, onPatch };
}

describe("plugin settings", () => {
  it("lists settings by group with the rest and the permissions after them", () => {
    const { editor } = mountEditor();
    expect(
      editor.sections().map(({ fields, id }) => [id, fields.map(({ property }) => property)]),
    ).toEqual([
      ["connection", ["endpoint"]],
      ["__ungrouped", ["limit", "mode"]],
    ]);
    expect(editor.links().map(({ id }) => id)).toEqual([
      "connection",
      "__ungrouped",
      "__permissions",
    ]);
  });

  it("shows the access that applies while the configuration does not set it", () => {
    const { field } = mountEditor();
    const prompt = field("allowPromptModification")!;
    const conversation = field("allowConversationAccess")!;
    expect(prompt.value).toBeUndefined();
    expect(effectiveSettingValue(prompt)).toBe(true);
    expect(effectiveSettingValue(conversation)).toBe(false);
  });

  it("finds settings by group title and forgets the search with the plugin", () => {
    const { editor, input } = mountEditor();
    editor.setQuery(" CONNECTION ");
    expect(editor.sections().map(({ id }) => id)).toEqual(["connection"]);
    expect(editor.permissions()).toBeNull();
    editor.setQuery("nothing like this");
    expect(editor.emptyText()).toBeTruthy();
    input.update((current) => ({ ...current, pluginId: "other" }));
    expect(editor.query()).toBe("");
  });

  it("resets a required setting to its default and others to nothing", () => {
    const { field, onPatch } = mountEditor();
    resetSetting(field("mode")!);
    resetSetting(field("limit")!);
    resetSetting(field("endpoint")!);
    const path = ["plugins", "entries", "workboard", "config"];
    expect(onPatch.mock.calls).toEqual([
      [[...path, "mode"], "auto"],
      [[...path, "limit"], undefined],
    ]);
  });

  it("cannot be edited without permission or connection", () => {
    for (const overrides of [{ canEdit: false }, { connected: false }]) {
      const { field, onPatch } = mountEditor(overrides);
      expect(field("mode")?.disabled).toBe(true);
      resetSetting(field("mode")!);
      expect(onPatch).not.toHaveBeenCalled();
    }
  });

  it("does not say that nothing can be set before the plugin was inspected", () => {
    const { editor, input } = mountEditor({ inspection: null, inspectionPending: true });
    expect(editor.permissions()).toEqual({ fields: [], loading: true });
    editor.setQuery("nothing like this");
    expect(editor.emptyText()).toBeNull();
    input.update((current) => ({ ...current, inspection: createInspectResult() }));
    expect(editor.emptyText()).toBeTruthy();
  });

  it("keeps the settings of single plugins out of the shared ones", () => {
    const { input } = mountEditor();
    const params = createAdvancedPluginSettings(input)();
    expect(Object.keys(params?.schema.properties ?? {})).toEqual(["enabled"]);
    expect(params?.path).toEqual(["plugins"]);
  });
});

describe("configuration failure", () => {
  function mountFailure(overrides: Partial<ConfigFailureInput>) {
    const state = createInitialConfigState();
    const input = signal<ConfigFailureInput>({
      state,
      schemaRead: null,
      hasSettings: true,
      ...overrides,
    });
    const failure = runInInjectionContext(createPageInjector(), () => createConfigFailure(input));
    TestBed.tick();
    return { failure, input, state };
  }

  it("separates a failed read from a later failed write", async () => {
    const { failure, input, state } = mountFailure({
      schemaRead: Promise.resolve({ ok: false, error: "Schema unavailable" }),
    });
    state.lastError = "Schema unavailable";
    input.update((current) => ({ ...current }));
    await eventually(() => expect(failure()?.cause).toBe("read"));
    state.lastError = "Autosave failed";
    input.update((current) => ({ ...current }));
    expect(failure()).toEqual({ text: "Autosave failed", cause: "write" });
    input.update((current) => ({ ...current, hasSettings: false }));
    expect(failure()?.cause).toBe("read");
  });

  it("follows the current configuration read", async () => {
    const { failure, input, state } = mountFailure({});
    const read = beginConfigRead(state, gatewayClient());
    state.lastError = "Config unavailable";
    read.completion.resolve({ ok: false, error: "Config unavailable" });
    input.update((current) => ({ ...current }));
    TestBed.tick();
    await eventually(() => expect(failure()?.cause).toBe("read"));
  });
});

describe("installed plugins", () => {
  it("lists installed plugins by name and searches name, id, description and package", () => {
    const list = createInstalledPlugins(() => [
      createPlugin({ id: "b", name: "Zebra", description: "stripes", packageName: "@x/zebra" }),
      createPlugin({ id: "a", name: "Ant", description: "small" }),
      createPlugin({ id: "c", name: "Missing", installed: false }),
    ]);
    expect(list.rows().map(({ name }) => name)).toEqual(["Ant", "Zebra"]);
    list.setQuery(" STRIPES ");
    expect(list.rows().map(({ id }) => id)).toEqual(["b"]);
    list.setQuery("missing");
    expect(list.emptyText()).toBeTruthy();
  });
});

describe("plugin tools", () => {
  const rows = (blocks: readonly string[] | null | undefined, ids = ["board_add", "board_list"]) =>
    describePluginTools({
      pluginId: "workboard",
      plugins: [{ id: "workboard" }, { id: "other_plugin" }],
      tools: ids.map((id) => ({ id, label: id })),
      blocks,
    });

  it("tells a blocked tool from one that a wider rule blocks", () => {
    expect(rows(["board_add"]).map(({ access }) => access)).toEqual([
      { blockedByRule: false, allowed: false },
      { blockedByRule: false, allowed: true },
    ]);
    for (const rule of ["group:plugins", "workboard", "board_*"]) {
      expect(rows([rule]).map(({ access }) => access?.blockedByRule)).toEqual([true, true]);
    }
  });

  it("offers no switch for a name that also means something else", () => {
    expect(rows([], ["read", "other_plugin", "odd name"]).map(({ access }) => access)).toEqual([
      null,
      null,
      null,
    ]);
    expect(rows(undefined)[0]?.access).toBeNull();
    expect(rows(null)[0]?.access?.allowed).toBeUndefined();
  });

  it("adds the id to labels that several tools share", () => {
    const tools = [
      { id: "a_1", label: "Add" },
      { id: "a_2", label: "Add" },
      { id: "a_3", label: "List" },
    ];
    expect(
      describePluginTools({ pluginId: "p", plugins: [], tools, blocks: [] }).map(
        ({ name }) => name,
      ),
    ).toEqual(["Add (a_1)", "Add (a_2)", "List"]);
  });
});
