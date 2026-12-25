import type {
  ModelsAuthSetApiKeyResult,
  ModelsProbeResult,
  SystemAgentSetupDetectResult,
  SystemAgentSetupVerifyResult,
  WizardNextResult,
  WizardStartResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import type {
  ModelAuthLogoutResult,
  ModelAuthOrderSetResult,
  ModelAuthProfileRenameResult,
  ModelAuthStatusProfile,
  ModelAuthStatusProvider,
  ModelAuthStatusResult,
  ModelProviderCapability,
} from "../../generated/repo/src/gateway/server-methods/models-auth-status.types.d.ts";
import { patchConfig } from "./config.ts";
import {
  type Answers,
  digest,
  type Emit,
  isRecord,
  optionalText,
  type Params,
  Refusal,
  strings,
  text,
  wait,
  type World,
} from "./kit.ts";

type Step = NonNullable<WizardNextResult["step"]>;
/** What a sign-in asks, and what happens after the last answer. */
type Wizard = { steps: Step[]; finish: () => Promise<Partial<WizardNextResult>> };

const step = (id: string, type: Step["type"], message: string, more: Partial<Step> = {}): Step => ({
  id: `mock-setup-${id}`,
  type,
  message,
  executor: "client",
  ...more,
});

const CANDIDATES: SystemAgentSetupDetectResult["candidates"] = [
  {
    kind: "codex-cli",
    brandId: "openai",
    label: "Codex CLI",
    detail: "Signed in on this computer",
    modelRef: "openai/gpt-5",
    recommended: true,
    credentials: true,
  },
  {
    kind: "claude-cli",
    brandId: "anthropic",
    label: "Claude Code",
    detail: "Signed in on this computer",
    modelRef: "anthropic/claude-sonnet-4-6",
    recommended: false,
    credentials: true,
  },
];

const OPTIONS = {
  manualProviders: [
    { id: "openai-api-key", brandId: "openai", groupLabel: "OpenAI", label: "API key", hint: "Billed per use" },
    { id: "anthropic-api-key", brandId: "anthropic", groupLabel: "Anthropic", label: "API key" },
    { id: "gemini-api-key", brandId: "google", groupLabel: "Google", label: "Google AI Studio API key" },
    { id: "openrouter-api-key", brandId: "openrouter", label: "OpenRouter API key" },
    { id: "mistral-api-key", brandId: "mistral", groupLabel: "Mistral AI", label: "API key" },
  ],
  authOptions: [
    {
      id: "openai-oauth",
      brandId: "openai",
      groupLabel: "OpenAI",
      label: "Sign in with ChatGPT",
      hint: "Uses your subscription",
      kind: "oauth",
      featured: true,
    },
    {
      id: "github-copilot",
      brandId: "github-copilot",
      label: "GitHub Copilot",
      hint: "Sign in with a one-time code",
      kind: "device-code",
      featured: false,
    },
    {
      id: "custom",
      label: "Custom provider",
      hint: "Any server with an OpenAI or Anthropic compatible API",
      kind: "custom",
      featured: false,
    },
  ],
  prepareOptions: [
    {
      id: "ollama",
      brandId: "ollama",
      label: "Ollama",
      hint: "Local models on this computer or on a server",
      actionLabel: "Choose connection",
    },
    {
      id: "lmstudio",
      brandId: "lmstudio",
      label: "LM Studio",
      hint: "Local models",
      actionLabel: "Connect server",
    },
  ],
} satisfies Pick<SystemAgentSetupDetectResult, "manualProviders" | "authOptions" | "prepareOptions">;

const MODEL_OF: Record<string, string> = {
  openai: "openai/gpt-5",
  anthropic: "anthropic/claude-sonnet-4-6",
  gemini: "google/gemini-3-pro",
  openrouter: "openrouter/auto",
  mistral: "mistral/mistral-large",
  "github-copilot": "github-copilot/gpt-5",
  ollama: "ollama/qwen3:8b",
  lmstudio: "lmstudio/qwen3-8b",
  custom: "custom/model",
};
const providerOf = (choice: string): string =>
  choice.replace(/-(?:api-key|oauth|token|cli)$/u, "").replace(/^codex$/u, "openai");

/** The setup of models: finding them, signing in, keys, and local models. */
export function setupAnswers(world: World): Answers {
  const { prepared } = world;

  async function configuredModel(): Promise<string | undefined> {
    const { config } = await world.ask("config.get");
    const agents = isRecord(config) && isRecord(config.agents) ? config.agents : {};
    const defaults = isRecord(agents.defaults) ? agents.defaults : {};
    const { model } = defaults;
    const primary = isRecord(model) ? model.primary : model;
    return typeof primary === "string" ? primary : undefined;
  }
  const useModel = (modelRef: string) =>
    patchConfig(world, { agents: { defaults: { model: { primary: modelRef } } } });
  async function detect(
    candidates: SystemAgentSetupDetectResult["candidates"],
  ): Promise<SystemAgentSetupDetectResult> {
    const model = await configuredModel();
    return {
      workspace: "/Users/demo/Projects/openclaw",
      setupComplete: model !== undefined,
      ...(model ? { configuredModel: model } : {}),
      candidates: [
        ...(model
          ? [
              {
                kind: "existing-model" as const,
                label: "Current model",
                detail: "Configured on this Gateway",
                modelRef: model,
                recommended: false,
                credentials: true,
              },
            ]
          : []),
        ...candidates,
      ],
      ...OPTIONS,
    };
  }

  const capability = (
    provider: string,
    apiKey: boolean,
    more: Partial<ModelProviderCapability> = {},
  ): ModelProviderCapability => ({
    provider,
    apiKeySupported: apiKey,
    quickApiKeySetup: apiKey,
    loginOptions: OPTIONS.authOptions.flatMap((option) =>
      "brandId" in option && option.brandId === provider ? [option] : [],
    ),
    ...more,
  });
  const providerCapabilities = [
    capability("openai", true, { featured: true }),
    capability("anthropic", true, { featured: true }),
    capability("google", true),
    capability("openrouter", true),
    capability("github-copilot", false),
  ];
  const authStatus = structuredClone(prepared["models.authStatus"]);
  const providers: ModelAuthStatusProvider[] =
    isRecord(authStatus) && Array.isArray(authStatus.providers) ? authStatus.providers : [];
  const providerNamed = (id: string): ModelAuthStatusProvider => {
    const known = providers.find((entry) => entry.provider === id);
    if (known) return known;
    const added: ModelAuthStatusProvider = {
      provider: id,
      displayName: id,
      status: "missing",
      profiles: [],
    };
    providers.push(added);
    return added;
  };
  const addProfile = (id: string, profile: ModelAuthStatusProfile) => {
    const provider = providerNamed(id);
    provider.profiles = [
      ...provider.profiles.filter(({ profileId }) => profileId !== profile.profileId),
      { ...profile, renameSupported: true, logoutSupported: true, source: "saved" },
    ];
    provider.status = profile.status;
  };
  for (const { profiles } of providers) {
    for (const profile of profiles) {
      Object.assign(profile, { renameSupported: true, logoutSupported: true, source: "saved" });
    }
  }

  const wizards = new Map<string, Wizard>();
  const status = new Map<string, "done" | "cancelled">();
  function begin(sessionId: string, wizard: Wizard): WizardStartResult | Promise<WizardStartResult> {
    wizards.set(sessionId, wizard);
    const [first] = wizard.steps;
    if (first) return { sessionId, done: false, status: "running", step: first };
    return complete(sessionId, wizard).then((result) => ({ sessionId, ...result }));
  }
  async function complete(sessionId: string, wizard: Wizard): Promise<WizardNextResult> {
    wizards.delete(sessionId);
    const result = await wizard.finish();
    status.set(sessionId, "done");
    return { done: true, status: "done", ...result };
  }
  function signIn(choice: string, activate: boolean): Wizard {
    const provider = providerOf(choice);
    const steps: Record<string, Step[]> = {
      "github-copilot": [
        step("code", "note", "Enter this code on GitHub.", {
          title: "GitHub Copilot",
          externalUrl: "https://github.com/login/device",
          deviceCode: { code: "WDJB-MJHT", expiresInMinutes: 15 },
        }),
      ],
      ollama: [
        step("server", "text", "Address of the Ollama server", {
          title: "Ollama",
          initialValue: "http://127.0.0.1:11434",
        }),
        step("model", "select", "Which model should OpenClaw use?", {
          options: [
            { value: "qwen3:8b", label: "qwen3:8b", hint: "5.2 GB" },
            { value: "gpt-oss:20b", label: "gpt-oss:20b", hint: "14 GB" },
          ],
          initialValue: "qwen3:8b",
        }),
      ],
      lmstudio: [
        step("server", "text", "Address of the LM Studio server", {
          title: "LM Studio",
          initialValue: "http://127.0.0.1:1234",
        }),
      ],
      custom: [
        step("base", "text", "Base URL of the API", { placeholder: "https://models.example.test/v1" }),
        step("key", "text", "API key", { sensitive: true }),
        step("model", "text", "Name of the model"),
      ],
    };
    return {
      steps: steps[provider] ?? [
        step("redirect", "text", "Paste the address of the page that sign-in ends on.", {
          title: "Sign in",
          externalUrl: "https://auth.example.test/authorize",
          placeholder: "http://localhost:1455/auth/callback?code=…",
        }),
      ],
      finish: async () => {
        const modelRef = MODEL_OF[provider] ?? MODEL_OF.custom ?? "custom/model";
        addProfile(provider, {
          profileId: `${provider}:default`,
          type: provider === "custom" ? "api_key" : "oauth",
          status: "ok",
        });
        if (!activate) return { preparedModelRef: modelRef };
        await useModel(modelRef);
        return { modelActivation: { modelRef } };
      },
    };
  }

  const pulls = new Map<string, { cancelled: boolean }>();
  async function pull(pullId: string, emit: Emit): Promise<{ outcome: string }> {
    const run = { cancelled: false };
    pulls.set(pullId, run);
    const total = 5_200_000_000;
    const progress = (payload: Record<string, unknown>) =>
      emit("plugin.ollama.pull.progress", { pullId, ...payload });
    progress({ status: "pulling manifest" });
    for (let part = 0; part <= 10 && !run.cancelled; part++) {
      progress({ status: "pulling 8f2b1c", total, completed: (total / 10) * part });
      await wait(400);
    }
    pulls.delete(pullId);
    return { outcome: run.cancelled ? "cancelled" : "succeeded" };
  }

  return {
    "openclaw.setup.options": () => detect([]),
    "openclaw.setup.detect": async () => {
      await wait(600);
      return detect(CANDIDATES);
    },
    "openclaw.setup.verify": async () => {
      await wait(700);
      const modelRef = await configuredModel();
      return (
        modelRef
          ? { ok: true, modelRef, latencyMs: 640 }
          : { ok: false, status: "unavailable", error: "No model is configured." }
      ) satisfies SystemAgentSetupVerifyResult;
    },
    "openclaw.setup.activate.start": async (params) => {
      const kind = text(params, "kind");
      const provider = providerOf(optionalText(params, "authChoice") ?? kind);
      if (kind === "api-key" && !optionalText(params, "apiKey")) {
        throw new Refusal("Enter an API key.");
      }
      const modelRef =
        optionalText(params, "modelRef") ?? MODEL_OF[provider] ?? (await configuredModel());
      if (!modelRef) throw new Refusal("No model is configured.");
      await wait(900);
      return begin(text(params, "sessionId"), {
        steps: [],
        finish: async () => {
          if (kind === "api-key") {
            const profileId = `${provider}:default`;
            addProfile(provider, { profileId, type: "api_key", status: "static" });
          }
          await useModel(modelRef);
          return { modelActivation: { modelRef } };
        },
      });
    },
    "openclaw.setup.auth.start": (params) =>
      begin(text(params, "sessionId"), signIn(text(params, "authChoice"), true)),
    "openclaw.setup.prepare.start": (params) =>
      begin(text(params, "sessionId"), signIn(text(params, "authChoice"), false)),
    "openclaw.setup.runtime.start": (params) =>
      begin(text(params, "sessionId"), {
        steps: [],
        finish: async () => {
          await patchConfig(world, isRecord(params.configPatch) ? params.configPatch : {});
          return {};
        },
      }),
    "models.authLogin": (params) =>
      begin(
        text(params, "sessionId"),
        signIn(optionalText(params, "authChoice") ?? text(params, "provider"), params.selectModel === true),
      ),
    "wizard.next": (params) => {
      const sessionId = text(params, "sessionId");
      const wizard = wizards.get(sessionId);
      if (!wizard) return world.original("wizard.next", params);
      const answer = isRecord(params.answer) ? params.answer : undefined;
      const [current] = wizard.steps;
      if (answer && answer.stepId === current?.id) {
        if (current?.sensitive && !answer.value) {
          return { done: false, status: "running", step: current } satisfies WizardNextResult;
        }
        wizard.steps.shift();
      }
      const [next] = wizard.steps;
      return next
        ? ({ done: false, status: "running", step: next } satisfies WizardNextResult)
        : complete(sessionId, wizard);
    },
    "wizard.status": (params) => ({
      status: status.get(text(params, "sessionId")) ?? "running",
    }),
    "wizard.cancel": (params) => {
      const sessionId = text(params, "sessionId");
      wizards.delete(sessionId);
      status.set(sessionId, "cancelled");
      return { status: "cancelled" };
    },
    "models.authStatus": () =>
      ({
        ts: Date.now(),
        providers: structuredClone(providers),
        providerCapabilities,
      }) satisfies ModelAuthStatusResult,
    "models.authSetApiKey": (params) => {
      const provider = text(params, "provider");
      const profileId = optionalText(params, "profileId") ?? `${provider}:default`;
      text(params, "apiKey");
      addProfile(provider, { profileId, type: "api_key", status: "static" });
      return { provider, profileId } satisfies ModelsAuthSetApiKeyResult;
    },
    "models.authLogout": (params) => {
      const provider = providerNamed(text(params, "provider"));
      const ids = strings(params.profileIds);
      const removed = provider.profiles.filter(
        ({ profileId }) => ids.length === 0 || ids.includes(profileId),
      );
      provider.profiles = provider.profiles.filter((profile) => !removed.includes(profile));
      if (provider.profiles.length === 0) provider.status = "missing";
      return {
        provider: provider.provider,
        removedProfiles: removed.map(({ profileId }) => profileId),
        abortedRunIds: [],
      } satisfies ModelAuthLogoutResult;
    },
    "models.authOrderSet": (params) => {
      const provider = providerNamed(text(params, "provider"));
      const order = strings(params.profileIds);
      provider.profileOrder = order.length > 0 ? order : undefined;
      provider.profileOrderStored = order.length > 0;
      return {
        provider: provider.provider,
        profileIds: order.length > 0 ? order : null,
      } satisfies ModelAuthOrderSetResult;
    },
    "models.authProfileRename": (params) => {
      const profileId = text(params, "profileId");
      const displayName = optionalText(params, "displayName");
      for (const { profiles } of providers) {
        for (const profile of profiles) {
          if (profile.profileId === profileId) profile.displayName = displayName;
        }
      }
      return { profileId, displayName: displayName ?? null } satisfies ModelAuthProfileRenameResult;
    },
    "models.probe": async (params) => {
      const provider = providerNamed(text(params, "provider"));
      await wait(500);
      const results: ModelsProbeResult["results"] = provider.profiles.map((profile) => ({
        profileId: profile.profileId,
        label: profile.displayName ?? profile.profileId,
        status: "ok",
        latencyMs: 480 + (Number.parseInt(digest(profile.profileId).slice(0, 2), 16) % 200),
      }));
      return {
        provider: provider.provider,
        status: results.length > 0 ? "ok" : "auth",
        ...(results.length > 0 ? { latencyMs: 520 } : { error: "No account is connected." }),
        results,
      } satisfies ModelsProbeResult;
    },
    "ollama.pull.search": (params: Params) => {
      const query = optionalText(params, "query")?.toLowerCase() ?? "";
      return {
        models: [
          { name: "qwen3:8b", pulls: 8_400_000, size: 5_200_000_000, fit: 38 },
          { name: "gpt-oss:20b", pulls: 5_100_000, size: 14_000_000_000, fit: 74 },
          { name: "llama4:70b", pulls: 2_900_000, size: 43_000_000_000, fit: 128 },
        ].filter(({ name }) => name.includes(query)),
      };
    },
    "ollama.pull.start": (params, emit) => pull(text(params, "pullId"), emit),
    "ollama.pull.cancel": (params) => {
      const run = pulls.get(text(params, "pullId"));
      if (run) run.cancelled = true;
      return { ok: run !== undefined };
    },
  };
}
