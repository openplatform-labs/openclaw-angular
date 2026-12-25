import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ModelPickerParams } from "@ui/components/model-picker-options.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  createDefaultModels,
  utilityOverrideRows,
  type DefaultModelsInput,
} from "./default-models";
import { createModelSettingsRows } from "./model-settings-rows";
import { providerCard } from "./testing/provider-fixtures";

function mount(overrides: Partial<DefaultModelsInput> = {}) {
  const calls = {
    onCatalogRetry: vi.fn<DefaultModelsInput["onCatalogRetry"]>(),
    onDecisionChange: vi.fn<DefaultModelsInput["onDecisionChange"]>(),
    onFallbackChange: vi.fn<DefaultModelsInput["onFallbackChange"]>(),
    onFastModeChange: vi.fn<DefaultModelsInput["onFastModeChange"]>(),
    onFastModeReset: vi.fn<DefaultModelsInput["onFastModeReset"]>(),
    onPrimaryChange: vi.fn<DefaultModelsInput["onPrimaryChange"]>(),
    onSubagentChange: vi.fn<DefaultModelsInput["onSubagentChange"]>(),
    onThinkingChange: vi.fn<DefaultModelsInput["onThinkingChange"]>(),
    onThinkingReset: vi.fn<DefaultModelsInput["onThinkingReset"]>(),
    onUtilityChange: vi.fn<DefaultModelsInput["onUtilityChange"]>(),
    onUtilityFallbackChange: vi.fn<DefaultModelsInput["onUtilityFallbackChange"]>(),
  };
  const input = signal<DefaultModelsInput>({
    authStatus: null,
    automaticUtilityModel: undefined,
    busy: {},
    cards: [providerCard({ apiKey: { source: "env" } })],
    catalogDiscoveryError: null,
    catalogReceipt: null,
    configBusy: false,
    configuredModels: [],
    decisionModels: [],
    defaultModels: { primary: "", fallbacks: [], utilityModel: null },
    defaultsMutationBlockedReason: null,
    defaultsSaving: false,
    defaultsSavingField: null,
    fastMode: undefined,
    fastModeOverridden: false,
    messages: {},
    thinkingLevel: undefined,
    thinkingOverridden: false,
    utilityOverrides: [],
    utilityRuntime: undefined,
    ...calls,
    ...overrides,
  });
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  onTestFinished(() => injector.destroy());
  const page = runInInjectionContext(injector, () => {
    const defaults = createDefaultModels(input);
    return { ...defaults, rows: createModelSettingsRows(defaults.settings) };
  });
  TestBed.tick();
  return {
    ...calls,
    page,
    set(patch: Partial<DefaultModelsInput>) {
      input.update((current) => ({ ...current, ...patch }));
      TestBed.tick();
    },
  };
}

const option = (picker: Pick<ModelPickerParams, "options">, label: string) =>
  picker.options.find((entry) => entry.label === label);
const values = (picker: Pick<ModelPickerParams, "options">) =>
  picker.options.map(({ value }) => value);

const models = [
  { provider: "fixture", id: "ready", name: "Ready", available: true },
  { provider: "fixture", id: "blocked", name: "Blocked", available: false },
  { provider: "fixture", id: "last", name: "Last", available: true },
];

describe("model choices", () => {
  it("offers a harness for the primary or fallback without the primary again", () => {
    const { page, onPrimaryChange, onFallbackChange } = mount({
      configuredModels: ["First", "Second"].map((name) => ({
        id: name.toLowerCase(),
        name,
        provider: "openai",
        available: true,
        agentRuntime: { id: "codex", source: "model" },
        defaultModelRuntimes: {
          base: { agentRuntime: { id: "openclaw", source: "model" }, available: true },
          alternatives: [
            { agentRuntime: { id: "codex", source: "model" }, available: true },
            { agentRuntime: { id: "hidden", source: "model" }, manualSelectionAllowed: false },
            { agentRuntime: { id: "offline", source: "model" }, available: false },
          ],
        },
      })),
      defaultModels: {
        primary: "openai/first",
        fallbacks: ["openai/second"],
        utilityModel: null,
        runtimes: { "openai/first": { id: "codex" } },
      },
    });
    const primary = page.rows.primary();
    expect(option(primary, "First · Codex")?.value).toBe(primary.value);
    expect(primary.options.some(({ label }) => label.includes("Hidden"))).toBe(false);
    const offline = option(primary, "First · Offline");
    expect(offline?.disabled).toBe(true);
    primary.onChange(offline?.value ?? "");
    expect(onPrimaryChange).not.toHaveBeenCalled();
    primary.onChange(option(primary, "First · OpenClaw")?.value ?? "");
    expect(onPrimaryChange).toHaveBeenCalledExactlyOnceWith("openai/first", {
      id: "openclaw",
      base: "openclaw",
    });
    const fallback = page.rows.fallback();
    expect(fallback.options.some(({ label }) => label.startsWith("First"))).toBe(false);
    fallback.onChange(option(fallback, "Second · Codex")?.value ?? "");
    expect(onFallbackChange).toHaveBeenLastCalledWith("openai/second", {
      id: "codex",
      base: "openclaw",
    });
    fallback.onChange("");
    expect(onFallbackChange).toHaveBeenLastCalledWith(null);
  });

  it("returns a saved harness to the ordinary base when the gateway lists no choices", () => {
    const { page, onPrimaryChange } = mount({
      configuredModels: [
        {
          provider: "openai",
          id: "current",
          name: "Current",
          available: true,
          agentRuntime: { id: "openclaw", source: "model" },
        },
      ],
      defaultModels: {
        primary: "openai/current",
        fallbacks: [],
        utilityModel: null,
        runtimes: { "openai/current": { id: "codex" } },
      },
    });
    const primary = page.rows.primary();
    expect(option(primary, "Current · Codex")).toMatchObject({
      value: "openai/current",
      disabled: true,
    });
    primary.onChange(JSON.stringify(["openai/current", "openclaw"]));
    expect(onPrimaryChange).toHaveBeenCalledExactlyOnceWith("openai/current", {
      id: "openclaw",
      base: "openclaw",
    });
  });

  it("keeps a saved unavailable model visible but not selectable", () => {
    const { page, onUtilityChange, onUtilityFallbackChange } = mount({
      configuredModels: models,
      defaultModels: {
        primary: "fixture/ready",
        fallbacks: ["fixture/blocked"],
        utilityModel: { primary: "fixture/blocked", fallbacks: ["fixture/ready", "fixture/last"] },
      },
    });
    const pickers = [
      page.rows.primary(),
      page.rows.fallback(),
      page.rows.subagent(),
      page.rows.utility(),
    ];
    for (const picker of pickers) {
      expect(option(picker, "Blocked")?.disabled).toBe(true);
    }
    expect(page.rows.moreOpen()).toBe(true);
    page.rows.utility().onChange("__openclaw_automatic_utility__");
    expect(onUtilityChange).toHaveBeenCalledExactlyOnceWith(null);
    const fallback = page.rows.utilityFallback();
    expect(fallback.value).toBe("fixture/ready");
    expect(fallback.description).toContain("1");
    expect(values(fallback)).not.toContain("fixture/blocked");
    fallback.onChange("fixture/last");
    expect(onUtilityFallbackChange).toHaveBeenLastCalledWith("fixture/last");
  });

  it("clears a saved subagent model back to not set", () => {
    const { page, onSubagentChange } = mount({
      configuredModels: models,
      defaultModels: {
        primary: "fixture/ready",
        fallbacks: [],
        utilityModel: null,
        subagentModel: "fixture/last",
      },
    });
    const picker = page.rows.subagent();
    expect(picker.value).toBe("fixture/last");
    picker.onChange("fixture/ready");
    expect(onSubagentChange).toHaveBeenLastCalledWith("fixture/ready");
    picker.onChange("__openclaw_inherit_subagent__");
    expect(onSubagentChange).toHaveBeenLastCalledWith(null);
  });

  it("offers decision models without a chat provider and locks them without access", () => {
    const { page, set } = mount({
      decisionModels: [
        { provider: "typesafe", id: "jev-latest", name: "Jev", pluginId: "typesafe" },
      ],
      defaultModels: {
        primary: "",
        fallbacks: [],
        utilityModel: null,
        decisionModel: "typesafe/retired",
      },
    });
    expect(page.rows.decision().disabled).toBe(false);
    expect(values(page.rows.decision())).toEqual(["", "typesafe/jev-latest", "typesafe/retired"]);
    set({ defaultsMutationBlockedReason: "Read only" });
    expect(page.rows.decision()).toMatchObject({ disabled: true, title: "Read only" });
  });

  it("changes no model without access or while the config is saved", () => {
    const { page, set, onPrimaryChange } = mount({
      configuredModels: models,
      defaultsMutationBlockedReason: "Read only",
    });
    page.rows.primary().onChange("fixture/ready");
    expect(page.rows.primary().options.every((entry) => entry.disabled)).toBe(true);
    set({ defaultsMutationBlockedReason: null, configBusy: true });
    page.rows.primary().onChange("fixture/ready");
    expect(onPrimaryChange).not.toHaveBeenCalled();
    expect(page.rows.fallback().disabled).toBe(true);
  });
});

describe("behavior", () => {
  it("removes a stored value that equals the default and ignores an unchanged one", () => {
    const { page, onThinkingChange, onThinkingReset } = mount({
      configuredModels: [
        {
          provider: "fixture",
          id: "ready",
          name: "Ready",
          available: true,
          thinkingLevels: [{ id: "low", label: "low" }],
        },
      ],
      defaultModels: { primary: "fixture/ready", fallbacks: [], utilityModel: null },
      thinkingLevel: "retired",
      thinkingOverridden: true,
    });
    const thinking = page.rows.thinking();
    expect(thinking.options.map(({ value, disabled }) => [value, disabled])).toEqual([
      ["", false],
      ["low", false],
      ["retired", true],
    ]);
    thinking.choose("retired");
    expect(onThinkingChange).not.toHaveBeenCalled();
    thinking.choose("low");
    expect(onThinkingChange).toHaveBeenCalledExactlyOnceWith("low");
    thinking.choose("");
    expect(onThinkingReset).toHaveBeenCalledOnce();
  });

  it("offers the speeds of the model and locks the other setting while one is saved", () => {
    const { page, set, onFastModeChange } = mount({
      configuredModels: [
        {
          provider: "fixture",
          id: "ready",
          name: "Ready",
          available: true,
          supportsFastMode: true,
          serviceTiers: ["ultrafast"],
        },
      ],
      defaultModels: { primary: "fixture/ready", fallbacks: [], utilityModel: null },
      fastMode: false,
      fastModeOverridden: true,
    });
    expect(page.rows.speed().options.map(({ value }) => value)).toEqual([
      "",
      "auto",
      "on",
      "ultrafast",
      "off",
    ]);
    page.rows.speed().choose("on");
    expect(onFastModeChange).toHaveBeenCalledExactlyOnceWith(true);
    set({ defaultsSaving: true, defaultsSavingField: "fastMode" });
    expect(page.rows.speed()).toMatchObject({ disabled: false, saving: true });
    expect(page.rows.thinking()).toMatchObject({ disabled: true, saving: false });
  });
});

describe("catalog failure", () => {
  it("hides the last failure while a new discovery runs and ignores a replaced one", async () => {
    const [first, second] = [
      Promise.withResolvers<string | null>(),
      Promise.withResolvers<string | null>(),
    ];
    const { page, set } = mount({ catalogDiscoveryError: "Old failure" });
    expect(page.catalogError()).toBe("Old failure");
    set({ catalogReceipt: { promise: first.promise }, catalogDiscoveryError: null });
    expect(page.catalogError()).toBeNull();
    set({ catalogReceipt: { promise: second.promise } });
    first.resolve("Stale failure");
    await first.promise;
    expect(page.catalogError()).toBeNull();
    second.resolve("New failure");
    await second.promise;
    expect(page.catalogError()).toBe("New failure");
  });

  it("stays quiet about the catalog until something is set up", () => {
    const { page, set } = mount({
      cards: [providerCard({ modelCount: 0, availableModelCount: 0 })],
      catalogDiscoveryError: "Could not load models.",
    });
    expect(page.catalogError()).toBeNull();
    set({ defaultModels: { primary: "openai/gpt", fallbacks: [], utilityModel: null } });
    expect(page.catalogError()).toBe("Could not load models.");
  });
});

it("names what agents with their own utility model use", () => {
  expect(
    utilityOverrideRows(
      [
        {
          agentId: "forge",
          label: "Forge",
          model: "fixture/small",
          fallbacks: ["other/backup", "fixture/missing", "fixture/blank", "fixture/small@pin"],
        },
        { agentId: "quiet", label: "Quiet", model: "", fallbacks: [] },
      ],
      [
        { provider: "fixture", id: "small", name: "Swift" },
        { provider: "fixture", id: "backup", name: "Writer" },
        { provider: "other", id: "backup", name: "Writer" },
        { provider: "fixture", id: "blank", name: " " },
        { provider: "fixture", id: "small", name: "Swift", selectionRef: "fixture/small@pin" },
      ],
    ).map(({ text }) => text),
  ).toEqual([
    "Swift · fallbacks: Writer (other/backup), fixture/missing, fixture/blank, fixture/small@pin",
    "Disabled",
  ]);
});
