import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createAgentModelSettings, type AgentModelSettingsInput } from "./model-settings";

const INHERITED = "openai/gpt-5.4";
const OWN = "anthropic/claude-sonnet-4-6";
const NEXT = "google/gemini-3";

const catalog = [
  { provider: "openai", id: "gpt-5.4", name: "GPT-5.4", available: true },
  { provider: "anthropic", id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", available: true },
  { provider: "google", id: "gemini-3", name: "Gemini 3", available: true },
];

const agentConfig = (defaults: object, beta: object = {}) => ({
  agents: { defaults, entries: { beta } },
});

function mount(overrides: Partial<AgentModelSettingsInput> & { config?: object } = {}) {
  const calls = {
    onDecisionModelChange: vi.fn<AgentModelSettingsInput["onDecisionModelChange"]>(),
    onFastModeDefaultChange: vi.fn<AgentModelSettingsInput["onFastModeDefaultChange"]>(),
    onModelCatalogOpen: vi.fn<AgentModelSettingsInput["onModelCatalogOpen"]>(),
    onModelChange: vi.fn<AgentModelSettingsInput["onModelChange"]>(),
    onModelFallbacksChange: vi.fn<AgentModelSettingsInput["onModelFallbacksChange"]>(),
    onSubagentModelChange: vi.fn<AgentModelSettingsInput["onSubagentModelChange"]>(),
    onThinkingDefaultChange: vi.fn<AgentModelSettingsInput["onThinkingDefaultChange"]>(),
    onUtilityFallbacksChange: vi.fn<AgentModelSettingsInput["onUtilityFallbacksChange"]>(),
    onUtilityModelChange: vi.fn<AgentModelSettingsInput["onUtilityModelChange"]>(),
  };
  const { config = agentConfig({ model: INHERITED }), ...rest } = overrides;
  const form = { ...config };
  const input = signal<AgentModelSettingsInput>({
    agent: { id: "beta" },
    canUpdate: true,
    configForm: form,
    modelConfigForm: form,
    decisionModels: [],
    modelCatalog: catalog,
    ...calls,
    ...rest,
  });
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  onTestFinished(() => injector.destroy());
  return {
    ...calls,
    settings: runInInjectionContext(injector, () => createAgentModelSettings(input)),
    set: (patch: Partial<AgentModelSettingsInput>) =>
      input.update((current) => ({ ...current, ...patch })),
  };
}

const selected = (picker: {
  value: string;
  options: readonly { value: string; label: string }[];
}) => picker.options.find((option) => option.value === picker.value)?.label;

describe("inheritance", () => {
  it("names the inherited model and writes or clears the agent's own", () => {
    const { settings, onModelChange } = mount();
    const primary = settings.rows.primary();
    expect(selected(primary)).toBe(`Inherit default (${INHERITED})`);
    expect(primary.title).toBe(INHERITED);
    primary.onChange(OWN);
    primary.onChange("");
    expect(onModelChange.mock.calls).toEqual([
      ["beta", OWN],
      ["beta", null],
    ]);
  });

  it.each([
    ["the default", { subagents: { model: INHERITED } }, {}, `Inherit default (${INHERITED})`],
    ["no default", {}, {}, "Inherit default"],
    ["its own model", {}, { subagents: { model: OWN } }, "Claude Sonnet 4.6"],
  ])("shows %s for subagents", (_, defaults, beta, shown) => {
    const { settings, onSubagentModelChange } = mount({ config: agentConfig(defaults, beta) });
    const picker = settings.rows.subagent();
    expect(selected(picker)).toContain(shown);
    picker.onChange("__openclaw_inherit_subagent__");
    expect(onSubagentModelChange).toHaveBeenLastCalledWith("beta", null);
  });

  it("keeps a disabled utility model apart from an inherited one", () => {
    const { settings, onUtilityModelChange, onUtilityFallbacksChange } = mount({
      config: agentConfig({ utilityModel: INHERITED }, { utilityModel: "" }),
    });
    const picker = settings.rows.utility();
    expect(picker.value).toBe("");
    picker.onChange("__openclaw_inherit_utility__");
    expect(onUtilityModelChange).toHaveBeenLastCalledWith("beta", null);
    expect(settings.rows.utilityFallback().disabled).toBe(true);
    settings.utilityFallbackChain().change([OWN]);
    expect(onUtilityFallbacksChange).not.toHaveBeenCalled();
  });

  it("keeps an inherited speed apart from Off", () => {
    const { settings, onFastModeDefaultChange } = mount({
      config: agentConfig(
        { model: INHERITED, fastModeDefault: "ultrafast" },
        { fastModeDefault: false },
      ),
      modelCatalog: [
        {
          provider: "openai",
          id: "gpt-5.4",
          name: "GPT-5.4",
          available: true,
          supportsFastMode: true,
          serviceTiers: ["ultrafast"],
        },
      ],
    });
    const speed = settings.rows.speed();
    expect(speed.value).toBe("off");
    expect(speed.options.map(({ value }) => value)).toEqual(["", "auto", "on", "ultrafast", "off"]);
    expect(speed.options[0]?.label).toBe("Inherit default (Ultrafast)");
    speed.choose("");
    speed.choose("on");
    expect(onFastModeDefaultChange.mock.calls).toEqual([
      ["beta", null],
      ["beta", true],
    ]);
  });
});

describe("fallbacks", () => {
  it.each(["model", "utilityModel"] as const)(
    "edits the first %s fallback, keeps the rest and restores inheritance",
    (field) => {
      const page = mount({
        config: agentConfig(
          { [field]: { fallbacks: ["global/backup"] } },
          { [field]: { fallbacks: [OWN, "retired/tail"] } },
        ),
      });
      const chat = field === "model";
      const write = chat ? page.onModelFallbacksChange : page.onUtilityFallbacksChange;
      const picker = chat ? page.settings.rows.fallback() : page.settings.rows.utilityFallback();
      expect(selected(picker)).toContain("Claude Sonnet");
      picker.onChange(NEXT);
      picker.onChange("");
      picker.onChange("__openclaw_inherit_fallback__");
      expect(write.mock.calls).toEqual([
        ["beta", [NEXT, "retired/tail"]],
        ["beta", []],
        ["beta", null],
      ]);
    },
  );

  it("does not take the default fallbacks for an agent with its own model", () => {
    const defaults = { model: { primary: INHERITED, fallbacks: [NEXT] } };
    expect(mount({ config: agentConfig(defaults) }).settings.fallbackChain().value).toEqual([NEXT]);
    const own = mount({ config: agentConfig(defaults, { model: OWN }) }).settings.fallbackChain();
    expect(own.value).toEqual([]);
    expect(own.isExcluded(OWN)).toBe(true);
  });
});

it("uses the new model's levels while the agent list still describes the previous one", () => {
  const { settings } = mount({
    config: agentConfig({}, { model: NEXT }),
    modelCatalog: [
      {
        provider: "google",
        id: "gemini-3",
        name: "Gemini 3",
        available: true,
        thinkingLevels: [{ id: "low", label: "low" }],
      },
    ],
    agent: {
      id: "beta",
      model: { primary: INHERITED },
      thinkingLevels: [{ id: "high", label: "high" }],
      thinkingDefault: "high",
    },
  });
  expect(settings.rows.thinking().options.map(({ label }) => label)).toEqual([
    "Inherit default",
    "Low",
  ]);
});

it("shows what the gateway resolved but changes nothing until the config is readable", () => {
  const page = mount({
    agent: {
      id: "beta",
      model: { primary: OWN, fallbacks: [NEXT] },
      thinkingDefault: "high",
    },
    configForm: null,
    modelConfigForm: null,
  });
  const { rows, fallbackChain } = page.settings;
  expect(rows.primary()).toMatchObject({ value: OWN, disabled: true });
  expect(rows.thinking()).toMatchObject({ disabled: true });
  expect(rows.thinking().options[0]?.label).toBe("High");
  expect(fallbackChain()).toMatchObject({ value: [NEXT], disabled: true, allowCustom: false });
  rows.primary().onChange(NEXT);
  rows.thinking().choose("");
  fallbackChain().change([]);
  rows.decision().onChange("");
  for (const call of [
    page.onModelChange,
    page.onThinkingDefaultChange,
    page.onModelFallbacksChange,
    page.onDecisionModelChange,
  ]) {
    expect(call).not.toHaveBeenCalled();
  }
});
