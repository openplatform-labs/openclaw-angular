import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { WizardNextResult } from "@ui/api/types.ts";
import {
  createPageFixture,
  eventually,
  settle,
  type Handlers,
  type PageFixture,
} from "../../agents/state/testing/page-fixture";
import { createModelProvidersPageState } from "./model-providers-page-state";
import { loadModelProvidersRouteData } from "./route";

const METHODS = [
  "models.list",
  "models.authStatus",
  "models.probe",
  "models.authSetApiKey",
  "models.authLogout",
  "models.authLogin",
  "models.authProfileRename",
  "usage.status",
  "sessions.usage",
  "wizard.start",
  "wizard.next",
  "wizard.cancel",
  "wizard.status",
  "acpx.agents.list",
  "openclaw.setup.runtime.start",
  "ollama.pull.start",
  "ollama.pull.search",
];

const authStatus = (extra: object = {}) => ({
  ts: 1,
  providers: [
    {
      provider: "openai",
      displayName: "OpenAI",
      status: "ok",
      profiles: [
        { profileId: "openai:one", type: "oauth", status: "ok", logoutSupported: true },
        { profileId: "openai:two", type: "oauth", status: "ok", renameSupported: true },
      ],
    },
  ],
  providerCapabilities: [
    {
      provider: "example",
      apiKeySupported: true,
      loginOptions: [
        { id: "example-secret", brandId: "example", label: "Example API key", kind: "secret" },
      ],
    },
    { provider: "openai", apiKeySupported: true, quickApiKeySetup: true },
  ],
  ...extra,
});

let fixture: PageFixture;

async function create(
  handlers: Handlers = {},
  options: { scopes?: string[]; config?: Record<string, unknown>; methods?: string[] } = {},
) {
  fixture = await createPageFixture({
    path: "/settings/model-providers",
    methods: METHODS,
    ...options,
    handlers: {
      "models.authStatus": () => authStatus(),
      "models.list": () => ({
        models: [{ id: "cedar", provider: "openai", name: "Cedar", available: true }],
      }),
      "usage.status": () => ({ updatedAt: 1, providers: [] }),
      "acpx.agents.list": () => ({ agents: [] }),
      ...handlers,
    },
  });
  return fixture;
}

async function load(state: ReturnType<typeof createModelProvidersPageState>, search = "") {
  const data = await loadModelProvidersRouteData(fixture.context, {
    location: { pathname: "/settings/model-providers", search, hash: "" },
    signal: new AbortController().signal,
    shouldRun: () => true,
  });
  state.setRoute(data, false);
}

async function openPage(search = "") {
  const page = fixture.open(() => createModelProvidersPageState(fixture.context));
  await load(page.value, search);
  await eventually(() => expect(page.value.view().providerDetailsReady).toBe(true));
  await settle();
  return { ...page, state: page.value };
}

beforeEach(() => {
  sessionStorage.clear();
});
afterEach(() => {
  fixture.dispose();
  vi.restoreAllMocks();
});

it("shows the accounts and models of the selected agent", async () => {
  await create();
  const { state } = await openPage();
  const openai = state.view().cards.find((card) => card.id === "openai");
  expect(openai?.profiles).toHaveLength(2);
  expect(state.view()).toMatchObject({ canViewProfiles: true, loading: false });
  await eventually(() => expect(state.view().canMutate).toBe(true));
  expect(fixture.calls("models.authStatus")).toContainEqual(
    expect.objectContaining({ agentId: "main" }),
  );
});

it("blocks changes and account details without admin access", async () => {
  await create({}, { scopes: ["operator.read"] });
  const { state } = await openPage();
  expect(state.view()).toMatchObject({ canMutate: false, canViewProfiles: false });
  state.connectCatalogProvider("example");
  state.discover();
  await settle();
  expect(state.login.picker()).toBeNull();
  expect(state.discovery.busy).toBe(false);
});

it("ignores a read that finishes after another agent was selected", async () => {
  await create();
  const { state } = await openPage();
  const late = Promise.withResolvers<unknown>();
  fixture.handlers["models.authStatus"] = (params) =>
    Object(params).agentId === "main" ? late.promise : authStatus({ providers: [] });
  state.view().onRefresh();
  await settle();
  fixture.select("writer");
  await eventually(() => expect(state.view().credentialAgentLabel).toContain("Writer"));
  late.resolve(authStatus());
  await settle();
  expect(state.view().cards.flatMap((card) => card.profiles)).toEqual([]);
});

it("shows the chosen default while saving and restores the saved one on failure", async () => {
  await create();
  const { state } = await openPage();
  const previous = state.view().defaultModels.primary;
  const pending = Promise.withResolvers<boolean>();
  const patch = vi.spyOn(fixture.runtimeConfig, "patch").mockReturnValue(pending.promise);
  state.view().onPrimaryChange("openai/cedar");
  await eventually(() => expect(patch).toHaveBeenCalledTimes(1));
  expect(state.view().defaultModels.primary).toBe("openai/cedar");
  expect(state.view().defaultsSaving).toBe(true);
  pending.reject(new Error("Synthetic rejection"));
  await eventually(() => expect(state.view().defaultsSaving).toBe(false));
  expect(state.view().defaultModels.primary).toBe(previous);
  expect(state.view().messages["defaults"]?.text).toContain("Synthetic rejection");
  expect(state.view().defaultsSaved).toBe(false);
});

it("stores an API key for the agent and never keeps it after the save", async () => {
  await create({
    "models.authSetApiKey": () => ({ provider: "openai", profileId: "openai:key" }),
    "models.probe": () => ({ provider: "openai", status: "ok", results: [] }),
  });
  const { state } = await openPage();
  state.view().onOpenKeyEditor("openai");
  state.view().onKeyDraftChange("synthetic-key");
  expect(state.view().keyDraft).toBe("synthetic-key");
  state.view().onSaveKey("openai", "openai");
  await eventually(() => expect(fixture.calls("models.authSetApiKey")).toHaveLength(1));
  expect(fixture.calls("models.authSetApiKey")[0]).toMatchObject({ agentId: "main" });
  await eventually(() => expect(state.view().keyEditorProvider).toBeNull());
  expect(state.view().keyDraft).toBe("");
});

it("signs in through the wizard and refreshes the accounts", async () => {
  const answer = Promise.withResolvers<WizardNextResult>();
  await create({
    "models.authLogin": () => ({ done: false, status: "running" }),
    "wizard.next": (params) =>
      Object(params).answer
        ? answer.promise
        : {
            done: false,
            status: "running",
            step: { id: "credential", type: "text", sensitive: true, message: "Enter your key" },
          },
  });
  const { state } = await openPage();
  state.connectCatalogProvider("example");
  await eventually(() => expect(state.login.wizardViewProps.state.phase).toBe("step"));
  const wizard = state.login.wizardViewProps;
  wizard.onValueChange("synthetic-credential");
  expect(state.login.wizardViewProps.value).toBe("synthetic-credential");
  await eventually(() =>
    expect(state.login.wizardViewProps.state).toMatchObject({ phase: "step", busy: false }),
  );
  const reads = fixture.calls("models.authStatus").length;
  wizard.onAnswer("synthetic-credential");
  await eventually(() =>
    expect(state.login.wizardViewProps.state).toMatchObject({ phase: "step", busy: true }),
  );
  answer.resolve({ done: true, status: "done" });
  await eventually(() => expect(state.login.wizardViewProps.state.phase).toBe("done"));
  await eventually(() => expect(state.login.saving()).toBe(false));
  expect(fixture.calls("models.authStatus").length).toBeGreaterThan(reads);
  expect(state.view().loginMessage?.kind).toBe("success");
  state.login.wizardViewProps.onClose();
  expect(state.login.busy).toBe(false);
});

it("says when a cancelled sign-in is still finishing", async () => {
  await create({
    "models.authLogin": () => ({ done: false, status: "running" }),
    "wizard.next": () => ({
      done: false,
      status: "running",
      step: { id: "credential", type: "text", message: "Enter your key" },
    }),
    "wizard.cancel": () => ({ status: "running" }),
    "wizard.status": () => new Promise(() => {}),
  });
  const { state } = await openPage();
  state.connectCatalogProvider("example");
  await eventually(() => expect(state.login.wizardViewProps.state.phase).toBe("step"));
  expect(state.login.wizardViewProps.cancellationNotice).toBeNull();
  state.login.wizardViewProps.onCancel();
  await eventually(() =>
    expect(state.login.wizardViewProps.cancellationNotice).toEqual(expect.any(String)),
  );
  expect(state.login.busy).toBe(true);
});

it.each([
  ["resumes", "same-gateway", "step"],
  ["drops", "another-gateway", "idle"],
])("%s a sign-in after reconnecting to %s", async (_result, nextScope, phase) => {
  await create({
    "models.authLogin": () => ({ done: false, status: "running" }),
    "wizard.next": () => ({
      done: false,
      status: "running",
      step: { id: "credential", type: "text", message: "Enter your key" },
    }),
  });
  const hello = (recoveryScope: string) => {
    const current = fixture.gateway.snapshot.hello!;
    return { ...current, auth: { ...current.auth!, recoveryScope } };
  };
  fixture.publish({ hello: hello("same-gateway") });
  const { state } = await openPage();
  state.connectCatalogProvider("example");
  await eventually(() => expect(state.login.wizardViewProps.state.phase).toBe("step"));
  const reads = fixture.calls("wizard.next").length;
  fixture.publish({ phase: "connecting" });
  await eventually(() => expect(state.login.wizardViewProps.state.phase).toBe("starting"));
  fixture.publish({ phase: "connected", hello: hello(nextScope) });
  await eventually(() =>
    expect(state.login.wizardViewProps.state).toMatchObject(
      phase === "step" ? { phase, busy: false } : { phase },
    ),
  );
  expect(fixture.calls("wizard.next").length > reads).toBe(phase === "step");
});

const agent = (enabled: boolean) => ({
  id: "opencode",
  name: "OpenCode",
  runtimeId: "acp-opencode",
  installation: "installed",
  enabled,
});

it("lists detected coding apps and rolls a rejected switch back", async () => {
  await create({
    "acpx.agents.list": () => ({
      agents: [agent(true), { ...agent(false), id: "qwen", name: "Qwen", installation: "missing" }],
    }),
  });
  const { state } = await openPage();
  await eventually(() => expect(state.installedAgents.state().rows).toHaveLength(1));
  const row = () => state.installedAgents.state().rows[0];
  expect(row()).toMatchObject({ enabled: true, saving: false, blocked: false });
  const pending = Promise.withResolvers<boolean>();
  vi.spyOn(fixture.runtimeConfig, "patch").mockReturnValue(pending.promise);
  expect(state.installedAgents.setEnabled("opencode", false)).toBe(true);
  expect(state.installedAgents.setEnabled("opencode", false)).toBe(false);
  await eventually(() => expect(row()).toMatchObject({ enabled: false, saving: true }));
  pending.reject(new Error("Synthetic refusal"));
  await eventually(() => expect(row()).toMatchObject({ enabled: true, saving: false }));
  expect(row()?.message?.text).toContain("Synthetic refusal");
});

it("asks for consent before it enables a coding app, and drops it on an agent change", async () => {
  await create({
    "acpx.agents.list": () => ({ agents: [agent(false)] }),
    "openclaw.setup.runtime.start": () => ({ done: false, status: "running" }),
    "wizard.next": () => ({
      done: false,
      status: "running",
      step: { id: "consent", type: "confirm", message: "Allow runtime?" },
    }),
    "wizard.cancel": () => ({ status: "cancelled" }),
  });
  const { state } = await openPage();
  await eventually(() => expect(state.installedAgents.state().rows).toHaveLength(1));
  state.installedAgents.setEnabled("opencode", true);
  await eventually(() =>
    expect(state.installedAgents.wizardView()?.state).toMatchObject({ phase: "step" }),
  );
  expect(state.installedAgents.state().rows[0]).toMatchObject({ enabled: true, saving: true });
  expect(fixture.calls("openclaw.setup.runtime.start")[0]).toMatchObject({
    agentId: "main",
    runtimeId: "acp-opencode",
  });
  fixture.select("writer");
  await eventually(() => expect(state.installedAgents.wizardView()).toBeNull());
  await eventually(() =>
    expect(state.installedAgents.state().rows[0]).toMatchObject({ enabled: false, saving: false }),
  );
  expect(fixture.calls("wizard.cancel")).toHaveLength(1);
});

it("keeps a model download running after the page closed", async () => {
  const download = Promise.withResolvers<unknown>();
  await create({ "ollama.pull.start": () => download.promise });
  const first = await openPage();
  first.state.modelPull.setModel("cedar:latest");
  expect(first.state.modelPull.state().canStart).toBe(true);
  void first.state.modelPull.start();
  await eventually(() => expect(first.state.modelPull.state().running).toBe(true));
  first.close();
  const second = await openPage();
  expect(second.state.modelPull.state()).toMatchObject({ running: true, model: "cedar:latest" });
  const pullId = Object(fixture.calls("ollama.pull.start")[0]).pullId;
  fixture.publishEvent("plugin.ollama.pull.progress", { pullId, completed: 5, total: 10 });
  await eventually(() => expect(second.state.modelPull.state().percent).toBe(50));
  download.resolve({ outcome: "succeeded" });
  await eventually(() => expect(second.state.modelPull.state().result?.tone).toBe("success"));
  second.state.modelPull.dismiss();
  expect(second.state.modelPull.state().result).toBeNull();
});

it("opens the sign-in named by the address once and removes it from the address", async () => {
  await create({
    "models.authLogin": () => ({ done: false, status: "running" }),
    "wizard.next": () => new Promise(() => {}),
  });
  const search = "?connect=1&provider=example";
  fixture.visit(`/settings/model-providers${search}`);
  const { state } = await openPage(search);
  await eventually(() => expect(state.login.busy).toBe(true));
  await eventually(() =>
    expect(fixture.replace).toHaveBeenCalledWith("model-providers", {
      search: "?provider=example",
      hash: "",
    }),
  );
  expect(fixture.replace).toHaveBeenCalledTimes(1);
});

it("closes discovery for another agent and reports a setup failure on the page", async () => {
  await create();
  const { state } = await openPage();
  state.discover();
  const owner = state.discovery.opened();
  expect(owner).not.toBeNull();
  expect(state.view().discoverDisabled).toBe(true);
  state.discovery.loaded(owner!);
  state.discovery.failed(owner!, new Error("Synthetic setup failure"));
  expect(state.discovery.busy).toBe(false);
  expect(state.view().loginMessage?.text).toContain("Synthetic setup failure");
  state.discover();
  expect(state.view().loginMessage).toBeUndefined();
  fixture.select("writer");
  await eventually(() => expect(state.discovery.busy).toBe(false));
});
