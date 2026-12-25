import { computed, signal } from "@angular/core";
import type {
  CyberAccessProgram,
  GatewaySessionRow,
  ModelCatalogEntry,
  ModelCatalogResult,
} from "@ui/api/types.ts";
import type { ChatModelCatalogState } from "@ui/lib/model-catalog-store.ts";
import { createSessionsListResult } from "@ui/test-helpers/chat-model.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { resolveEffortPicker } from "../context/effort-picker";
import { resolveCatalogStatus, resolveModelAuthState } from "./catalog-status";
import { createModelControls, type ModelControlsOptions } from "./model-controls";
import { prepareModelGroups } from "./model-groups";
import { resolveModelPickerTrigger } from "./model-picker-trigger";
import { resolveModelRow } from "./model-row";
import { createModelPickerPage, modelOption } from "./testing/model-picker-page";

/** The settings of a session "main" that uses one of two models. */
function controlsFor(overrides: Partial<ModelControlsOptions> = {}) {
  const sessions = createSessionsListResult({ model: "primary", modelProvider: "example" });
  const session: GatewaySessionRow = {
    key: "main",
    kind: "direct",
    updatedAt: 0,
    ...sessions.sessions[0],
    thinkingLevel: "high",
    thinkingLevels: [
      { id: "low", label: "Low" },
      { id: "high", label: "High" },
    ],
  };
  const actions = {
    onModelSelect: vi.fn(async () => true),
    onThinkingSelect: vi.fn(async () => true),
    onFastModeSelect: vi.fn(async () => true),
  };
  const props = signal<ModelControlsOptions>({
    activeRunId: null,
    connected: true,
    gatewayAvailable: true,
    loading: false,
    modelSwitching: false,
    modelCatalogState: { hasSnapshot: true, status: "ready" },
    sending: false,
    stream: null,
    sessionKey: "main",
    modelCatalog: ["primary", "other"].map((id) => ({
      id,
      name: id,
      provider: "example",
      supportsFastMode: true,
    })),
    selectedSession: session,
    thinkingSession: session,
    sessionsResult: sessions,
    ...actions,
    ...overrides,
  });
  const controls = createModelControls(props);
  const option = (id: string) =>
    controls().model.modelOptions.find((entry) => entry.value === `example/${id}`);
  const active = () =>
    prepareModelGroups(controls().model).providerGroups.flatMap(([, group]) =>
      [...group.lead, ...group.more].filter(
        (entry) => resolveModelRow(entry, controls().model).selected && !entry.runtimeOverride,
      ),
    )[0];
  return {
    ...actions,
    session,
    controls,
    option,
    active,
    trigger: () => resolveModelPickerTrigger(controls().model),
    effort: () => controls().effort,
    update: (patch: Partial<ModelControlsOptions>) =>
      props.update((current) => ({ ...current, ...patch })),
  };
}

describe("what can be changed", () => {
  it.each([
    { name: "sending", sending: true },
    { name: "preparing", activeRunId: "active-run" },
    { name: "streaming", stream: "A reply in progress" },
  ])("changes model, effort and speed while $name", async ({ name: _, ...busy }) => {
    const view = controlsFor(busy);
    const { model, effort } = view.controls();
    expect(model.disabled).toBe(false);
    expect(effort.disabled).toBe(false);
    expect(effort.thinkingDisabled).toBe(false);
    expect(effort.fastMode.disabled).toBe(false);
    await model.onModelSelect("example/other", model.sessionKey);
    expect(view.onModelSelect).toHaveBeenCalledWith("example/other", "main", undefined);
    await effort.onThinkingSelect("low", effort.sessionKey);
    expect(view.onThinkingSelect).toHaveBeenCalledWith("low", "main");
    await effort.onFastModeSelect("on", effort.sessionKey);
    expect(view.onFastModeSelect).toHaveBeenCalledWith("on", "main");
  });

  it.each([
    { name: "offline", connected: false },
    { name: "missing backend", gatewayAvailable: false },
    { name: "model switch", modelSwitching: true },
    {
      name: "write denied",
      modelMutationDisabledReason: "Read only",
      effortMutationDisabledReason: "Read only",
    },
  ])("keeps the $name guard during a response", ({ name: _, ...guard }) => {
    const view = controlsFor({ ...guard, activeRunId: "active-run", stream: "Working" });
    const { model, effort } = view.controls();
    expect(model.disabled).toBe(true);
    expect(effort.disabled).toBe(true);
    expect(effort.thinkingDisabled).toBe(true);
    expect(effort.fastMode.disabled).toBe(true);
    if ("modelMutationDisabledReason" in guard) {
      expect(view.trigger().ariaDescription).toBe("Read only");
      expect(effort.disabledReason).toBe("Read only");
    }
  });

  it("offers a context size only while there is a choice, and locks it with its reason", () => {
    const contextWindowTarget = {
      contextWindow: "standard",
      contextWindowDefault: "standard",
      contextWindows: [
        { id: "standard", label: "Standard", contextWindow: 100_000 },
        { id: "extended", label: "Extended", contextWindow: 200_000 },
      ],
    };
    const view = controlsFor({
      contextWindowTarget,
      contextWindowMutationDisabledReason: "Admin only",
    });
    expect(view.controls().model.contextWindow).toMatchObject({
      selected: "standard",
      disabled: true,
    });
    view.update({ contextWindowTarget: { contextWindows: [] } });
    expect(view.controls().model.contextWindow).toBeUndefined();
    view.update({
      contextWindowTarget: { ...contextWindowTarget, contextWindow: "extended" },
      contextWindowMutationDisabledReason: undefined,
    });
    expect(view.controls().model.contextWindow).toMatchObject({
      selected: "extended",
      disabled: false,
    });
    view.update({ activeRunId: "run" });
    expect(view.controls().model.contextWindow?.disabled).toBe(true);
  });

  it("follows another session and another catalog", () => {
    const view = controlsFor();
    const select = (model: string) => {
      const sessions = createSessionsListResult({
        model,
        modelProvider: "example",
        modelOverrideSource: "user",
      });
      view.update({ selectedSession: sessions.sessions[0], sessionsResult: sessions });
    };
    select("other");
    expect(view.active()?.value).toBe("example/other");
    view.update({
      modelCatalog: [
        { id: "other", name: "Other refreshed", provider: "example", supportsFastMode: true },
        { id: "replacement", name: "Replacement", provider: "example", supportsFastMode: true },
      ],
    });
    expect(view.option("other")?.label).toBe("Other refreshed");
    expect(view.option("primary")).toBeUndefined();
    select("replacement");
    expect(view.active()?.value).toBe("example/replacement");
    expect(view.trigger().label).toContain("Replacement");
  });

  it("sees changes that the owner makes in place, with the next frame", () => {
    const sessions = createSessionsListResult({ model: "primary", modelProvider: "example" });
    const selectedSession: GatewaySessionRow = {
      key: "main",
      kind: "direct",
      updatedAt: 0,
      ...sessions.sessions[0],
      modelOverrideSource: "user",
    };
    const fastModeTarget: NonNullable<ModelControlsOptions["fastModeTarget"]> = {
      model: "primary",
      modelProvider: "example",
      fastMode: false,
      effectiveFastMode: false,
    };
    const view = controlsFor({ selectedSession, fastModeTarget });
    expect(view.trigger().label).toContain("primary");
    expect(view.effort().fastMode.active).toBe(false);
    selectedSession.model = "other";
    fastModeTarget.fastMode = true;
    fastModeTarget.effectiveFastMode = true;
    view.update({ stream: "A new activity frame" });
    expect(view.trigger().label).toContain("other");
    expect(view.effort().fastMode.active).toBe(true);
    fastModeTarget.effectiveFastMode = false;
    view.update({ stream: "Effective speed refreshed" });
    expect(view.effort().fastMode.active).toBe(false);
  });
});

describe("the effort", () => {
  it.each(["idle", "loading"] as const)(
    "shows the effort of the session, not to be changed, while the catalog is %s",
    (status) => {
      const view = controlsFor({ sessionRowCurrent: true });
      const pending: ChatModelCatalogState = { hasSnapshot: false, status };
      view.update({ modelCatalog: [], modelCatalogState: pending });
      expect(view.effort()).toMatchObject({
        reserved: false,
        disabled: true,
        thinkingDisabled: true,
      });
      expect(resolveEffortPicker(view.effort())?.label).toBe("Effort: High");
      view.update({ modelCatalogState: { ...pending, retired: true } });
      expect(view.effort().reserved).toBe(true);
      view.update({ modelCatalogState: pending, sessionRowCurrent: false });
      expect(view.effort().reserved).toBe(true);
    },
  );

  it("keeps the known effort visible until the same connection returns", () => {
    const view = controlsFor();
    view.update({
      connected: false,
      modelCatalogState: { hasSnapshot: true, status: "offline" },
    });
    expect(view.effort()).toMatchObject({ reserved: false, disabled: true });
    expect(resolveEffortPicker(view.effort())?.label).toBe("Effort: High");
    view.update({ connected: true, modelCatalogState: { hasSnapshot: true, status: "ready" } });
    expect(view.effort()).toMatchObject({ disabled: false, thinkingDisabled: false });
  });

  it.each([
    { hasSnapshot: false, initialized: false, status: "offline" as const },
    { hasSnapshot: false, retired: true, status: "offline" as const },
  ])("does not show an effort without a catalog: %j", (modelCatalogState) => {
    const view = controlsFor({ connected: false, modelCatalog: [], modelCatalogState });
    expect(view.effort().reserved).toBe(true);
  });

  it("keeps the access choice without borrowing it from another runtime or an old catalog", () => {
    const model = {
      id: "primary",
      name: "primary",
      provider: "example",
      supportsFastMode: true,
      agentRuntime: { id: "openclaw", source: "model" as const },
      availableAccessPrograms: {
        cyber: ["standard", "daybreak_blue"] satisfies CyberAccessProgram[],
      },
      cyberAccessProgramDefault: "daybreak_blue" as const,
      runtimeChoices: [{ agentRuntime: { id: "codex", source: "model" as const } }],
    };
    const onAccessProgramSelect = vi.fn();
    const view = controlsFor({
      modelCatalog: [model, { id: "other", name: "other", provider: "example" }],
      selectedAgentRuntime: "codex",
      requestedAccessProgram: "daybreak_red",
      onAccessProgramSelect,
    });
    const access = () => view.effort().accessProgram;
    expect(access()).toBeUndefined();
    view.update({ selectedAgentRuntime: "openclaw" });
    expect(access()).toMatchObject({ disabled: false });
    view.update({ requestedAccessProgram: undefined });
    expect(access()?.daybreak).toMatchObject({ visible: true });
    view.update({ modelCatalogState: { hasSnapshot: true, status: "loading", retired: true } });
    expect(access()).toBeUndefined();
    view.update({
      modelCatalogState: { hasSnapshot: true, status: "ready" },
      modelCatalog: [{ ...model, available: false }],
    });
    expect(access()?.disabled).toBe(true);
  });
});

describe("the policy of an administrator", () => {
  const models = ["primary", "fallback", "custom"].map((id) => ({
    id,
    name: `Permitted ${id}`,
    provider: "fixture",
    available: true,
  }));

  async function policyPage(catalog: ModelCatalogResult, retired = false) {
    const sessions = createSessionsListResult({
      model: "forbidden-current",
      modelProvider: "fixture",
      defaultsModel: "forbidden-default",
      defaultsProvider: "fixture",
    });
    const selectedSession: GatewaySessionRow = {
      key: "main",
      kind: "direct",
      updatedAt: 0,
      ...sessions.sessions[0],
      modelOverrideSource: "user",
    };
    const before = JSON.stringify(selectedSession);
    const onModelSelect = vi.fn(async () => undefined);
    const props = signal<ModelControlsOptions>({
      activeRunId: null,
      connected: true,
      gatewayAvailable: true,
      loading: false,
      modelCatalog: catalog.models,
      modelCatalogState: {
        hasSnapshot: !retired,
        status: retired ? "loading" : "ready",
        retired,
        modelSelectionPolicy: catalog.modelSelectionPolicy,
      },
      modelSwitching: false,
      modelPickerOpen: true,
      sending: false,
      sessionKey: "main",
      selectedSession,
      sessionsResult: sessions,
      stream: null,
      onModelSelect,
      onModelSetup: vi.fn(),
    });
    const { model } = createModelControls(props)();
    const page = await createModelPickerPage(model);
    expect(JSON.stringify(selectedSession)).toBe(before);
    return { ...page, onModelSelect };
  }

  it.each([undefined, "fixture/primary", "fixture/automatic", null])(
    "uses only the choices of the catalog and the default %s",
    async (defaultModel) => {
      const restricted = defaultModel !== undefined;
      const page = await policyPage({
        models,
        ...(restricted
          ? { modelSelectionPolicy: { restricted: true as const, defaultModel } }
          : {}),
      });
      const expected = ["fixture/primary", "fixture/fallback", "fixture/custom"];
      if (!restricted) {
        expected.push("fixture/forbidden-default", "fixture/forbidden-current");
      } else if (defaultModel === "fixture/automatic") {
        expected.push(defaultModel);
      }
      expect(page.values()).toHaveLength(expected.length);
      expect(page.values()).toEqual(expect.arrayContaining(expected));
      page.model("fixture/custom")?.select(new MouseEvent("click"));
      expect(page.onModelSelect).toHaveBeenCalledWith("fixture/custom", "main", undefined);
      if (!restricted) {
        return;
      }
      expect(page.root.textContent).not.toContain("forbidden");
      expect(page.picker.policyNote()).toContain("Your admin chooses");
      const reset = page.models().find((row) => row.entry.isDefault);
      if (defaultModel) {
        expect(reset?.entry.value).toBe(defaultModel);
        reset?.select(new MouseEvent("click"));
        expect(page.onModelSelect).toHaveBeenCalledWith("", "main", null);
      } else {
        expect(reset).toBeUndefined();
        expect(page.picker.trigger().label).toBe("Choose a model");
      }
    },
  );

  it.each([false, true])(
    "hides forbidden choices in an empty catalog (retired=%s)",
    async (retired) => {
      const page = await policyPage(
        {
          models: [],
          ...(retired
            ? {}
            : { modelSelectionPolicy: { restricted: true as const, defaultModel: null } }),
        },
        retired,
      );
      expect(page.models()).toEqual([]);
      expect(page.root.textContent).not.toContain("forbidden");
      if (!retired) {
        expect(page.picker.status()?.label).toContain("No models are permitted by your admin.");
        expect(page.picker.status()?.setup).toBeUndefined();
      }
    },
  );

  it("offers permitted runtimes and not the denied ones", async () => {
    const page = await policyPage({
      models: [
        {
          id: "primary",
          name: "Permitted primary",
          provider: "fixture",
          available: true,
          runtimeChoices: [true, false].map((manualSelectionAllowed) => ({
            agentRuntime: {
              id: manualSelectionAllowed ? "permitted-route" : "denied-route",
              source: "provider" as const,
            },
            manualSelectionAllowed,
          })),
        },
      ],
      modelSelectionPolicy: { restricted: true, defaultModel: "fixture/primary" },
    });
    const runtimes = page.picker.runtimes()?.map((choice) => choice.runtime);
    expect(runtimes).toContain("permitted-route");
    expect(runtimes).not.toContain("denied-route");
  });
});

describe("the size of the context", () => {
  const runtime = { id: "openclaw", source: "model" } as const;
  const catalogRows = (contextWindow: number, contextTokens?: number): ModelCatalogEntry[] =>
    ["astra", "sol"].map((id) => ({
      id,
      name: id,
      provider: "example",
      available: true,
      contextWindow,
      contextTokens,
      agentRuntime: runtime,
    }));

  function sizes(contextTokens: number | undefined, modelCatalog = catalogRows(872_000, 272_000)) {
    const sessionsResult = createSessionsListResult({
      model: "astra",
      modelProvider: "example",
      defaultsModel: "astra",
      defaultsProvider: "example",
    });
    const selectedSession: GatewaySessionRow | undefined = contextTokens
      ? {
          key: "main",
          kind: "direct",
          updatedAt: 0,
          ...sessionsResult.sessions[0],
          agentRuntime: runtime,
          contextTokens,
        }
      : undefined;
    const view = controlsFor({ selectedSession, sessionsResult, modelCatalog });
    const meta = (id: string) => {
      const entry = view.option(id);
      return entry && resolveModelRow(entry, view.controls().model).meta;
    };
    return { selected: meta("astra"), unselected: meta("sol") };
  }

  it("shows the budget of the catalog beside the maximum", () => {
    expect(sizes(undefined)).toEqual({
      selected: "272k active · 872k max",
      unselected: "272k active · 872k max",
    });
  });

  it("prefers the budget of the session for its own model only", () => {
    expect(sizes(258_400)).toEqual({
      selected: "258k active · 872k max",
      unselected: "272k active · 872k max",
    });
  });

  it("shows only the budget of the session when the catalog has a smaller maximum", () => {
    expect(sizes(258_400, catalogRows(128_000))).toEqual({ selected: "258k", unselected: "128k" });
  });
});

describe("models that cannot be used now", () => {
  it.each([true, false])("shows a cooldown on its heading or its row (all=%s)", async (all) => {
    const now = 1_800_000_000_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    onTestFinished(() => clock.mockRestore());
    const unavailable = {
      available: false,
      unavailableReason: "cooldown",
      unavailableUntil: now + 720_000,
    } as const;
    const sessionsResult = createSessionsListResult({
      model: "primary",
      modelProvider: "example",
      defaultsModel: "primary",
      defaultsProvider: "example",
    });
    const onModelSelect = vi.fn(async () => true);
    const view = controlsFor({
      sessionsResult,
      selectedSession: sessionsResult.sessions[0],
      modelPickerOpen: true,
      onModelSelect,
      modelCatalog: [
        { id: "primary", name: "Model", provider: "example", ...unavailable },
        {
          id: "other",
          name: "Other model",
          provider: "example",
          contextWindow: 400_000,
          ...(all ? unavailable : { available: true }),
        },
      ],
    });
    const page = await createModelPickerPage(view.controls().model);
    const row = page.model("example/primary");
    expect(row).toMatchObject({ inert: true, coolingDown: true, meta: "" });
    expect(row?.ariaLabel).toContain("Cooling down");
    expect(page.section("example")?.heading?.cooldown).toBe(all ? "Cooldown 12m" : undefined);
    expect(row?.cooldown).toBe(all ? undefined : "Cooldown 12m");
    expect(page.model("example/other")).toMatchObject({ inert: all, meta: all ? "" : "400k" });
    row?.select(new MouseEvent("click"));
    expect(onModelSelect).not.toHaveBeenCalled();
  });

  it.each([
    ["idle", false, undefined, undefined],
    ["loading", true, undefined, undefined],
    ["ready", true, ["openai"], undefined],
    ["loading", false, ["openai"], undefined],
    ["ready", false, ["openai"], undefined],
    [
      "error",
      true,
      undefined,
      "Couldn’t refresh the model list. Reopen the model picker to try again.",
    ],
    ["offline", true, undefined, "Disconnected"],
    ["ready", false, undefined, "No models available"],
  ] as const)(
    "presents %s with options=%s and pending=%j",
    (status, hasOptions, pending, label) => {
      const onSetup = vi.fn();
      const result = resolveCatalogStatus({
        state: {
          hasSnapshot: status !== "idle" && status !== "loading",
          status,
          pendingProviders: pending ? [...pending] : undefined,
        },
        hasOptions,
        hasSelectableOptions: hasOptions,
        onSetup,
      });
      expect(result?.label).toBe(label);
      result?.setup?.run();
      expect(onSetup).toHaveBeenCalledTimes(status === "ready" && !pending && !hasOptions ? 1 : 0);
    },
  );

  it.each([
    [
      "anthropic",
      "claude-cli",
      "missing-auth",
      "These Claude CLI models aren’t available to select.",
    ],
    [
      "anthropic",
      "claude-cli",
      "auth-failed",
      "These Claude CLI models aren’t available to select.",
    ],
    ["openai", undefined, "missing-auth", "Sign-in needed"],
  ] as const)(
    "explains rows of %s (runtime %s, %s)",
    (provider, agentRuntimeId, unavailableReason, text) => {
      const { providerGroups } = prepareModelGroups({
        modelOptions: [
          modelOption(provider, "model", { agentRuntimeId, disabled: true, unavailableReason }),
        ],
        selectedModelValue: "",
      });
      const open = { providerOpen: () => true, filtering: false };
      const state = resolveModelAuthState(providerGroups, open);
      expect(state?.text).toEqual([{ text, code: false }]);
      expect(state?.failed).toBe(unavailableReason === "auth-failed");
      if (agentRuntimeId) {
        expect(state?.setupLabel).toBe("Manage models");
      }
      expect(resolveModelAuthState(providerGroups, { ...open, filtering: true })).toBeNull();
    },
  );
});

describe("how a provider is signed in", () => {
  it("reads the accounts only when the picker opens", async () => {
    let reads = 0;
    const view = controlsFor({
      modelAuthStatusResult: {
        ts: 1,
        providers: [
          {
            provider: "example",
            displayName: "Example",
            status: "ok",
            get profiles() {
              reads += 1;
              return [
                { profileId: "example:oauth", type: "oauth" as const, status: "ok" as const },
              ];
            },
          },
        ],
      },
    });
    const page = await createModelPickerPage({ ...view.controls().model, open: false });
    expect(reads).toBe(0);
    page.picker.setOpen(true);
    await page.settle();
    expect(page.section("example")?.heading?.auth?.label).toBe("Subscription");
    expect(reads).toBeGreaterThan(0);
  });

  it.each(["api_key", "oauth"] as const)(
    "names a chosen saved %s account before the sign-in of Claude itself",
    async (type) => {
      const view = controlsFor({
        modelPickerOpen: true,
        modelCatalog: [
          { id: "primary", name: "primary", provider: "example" },
          { id: "claude-test", name: "Claude test", provider: "claude-cli" },
        ],
        accountSelection: {
          kind: "shared",
          authProfileId: "anthropic:selected",
          label: "Saved account",
        },
        modelAuthStatusResult: {
          ts: 1,
          providers: [
            {
              provider: "claude-cli",
              displayName: "Claude CLI",
              status: "ok",
              profiles: [],
              nativeAuth: { kind: "subscription", plan: "Max" },
            },
            {
              provider: "anthropic",
              displayName: "Claude",
              status: "static",
              profiles: [
                {
                  profileId: "anthropic:selected",
                  type,
                  status: "static",
                  displayName: "Saved subscription",
                },
              ],
            },
          ],
        },
      });
      const page = await createModelPickerPage(view.controls().model);
      await page.selectTab("anthropic");
      expect(page.section("anthropic")?.heading?.auth?.label).toBe(
        type === "api_key" ? "API key" : "Saved subscription",
      );
    },
  );
});

it("does not repeat the selection for changes that have no part in it", () => {
  const view = controlsFor();
  const options = computed(() => view.controls().model.modelOptions);
  const before = options();
  view.update({ stream: "A new activity frame" });
  expect(options()).toBe(before);
});
