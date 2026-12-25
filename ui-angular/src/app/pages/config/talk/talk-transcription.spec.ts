import type { TalkCatalogResult } from "@openclaw/gateway-protocol";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { invalidateModelAuthStatusRequests } from "@ui/lib/model-auth-request-state.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  buttonNamed,
  buttonsNamed,
  controlText,
  descriptionOf,
  press,
  rowTitled,
} from "../security/testing/settings-rows";
import {
  commit,
  renderReadyTalk,
  renderTalk,
  type RenderedTalk,
  type TalkOptions,
  TRANSCRIPTION_SCHEMA,
} from "./testing/render-talk";

type Transcription = TalkCatalogResult["transcription"];

const PROVIDER_PATH = ["talk", "transcription", "provider"];
const OPEN_MODELS = "Open Models";
const RETRY_DICTATION = "Retry dictation setup check";
const RETRY_VOICE_NOTES = "Retry voice note setup check";

const withTranscription = (transcription: Transcription): Pick<TalkOptions, "catalogRequest"> => ({
  catalogRequest: (_, catalog) => ({ ...catalog, transcription }),
});

const split = (provider?: string) => ({
  talk: {
    realtime: { mode: "stt-tts" },
    ...(provider !== undefined && { transcription: { provider } }),
  },
});

const voiceNotes = (provider: string, model: string) => ({
  media: {
    models: [{ provider, model, capabilities: ["audio"] }],
    audio: { preferredModel: `${provider}/${model}` },
  },
});

const canSetUp = (provider: string) => ({
  ts: 1,
  providers: [],
  providerCapabilities: [{ provider, apiKeySupported: true, quickApiKeySetup: true }],
});

/** The providers that a call can use, as the gateway reports them. */
const callRow = (talk: RenderedTalk) =>
  rowTitled(talk.element.querySelector("app-talk-transcription")!, "Provider");
const voiceNotesRow = (talk: RenderedTalk) => rowTitled(talk.element, "Voice notes");
const options = (talk: RenderedTalk) => talk.transcriptionPicker()?.options();

async function renderFallback() {
  const talk = await renderReadyTalk({
    authStatus: () => canSetUp("openrouter"),
    ...withTranscription({
      source: "media-understanding",
      keyOwnerAgentId: "ops",
      mediaOwnerAgentId: "writer",
      ready: true,
      activeProvider: "openai",
      providers: [
        { id: "openai", label: "OpenAI", configured: true },
        { id: "openrouter", label: "OpenRouter", configured: false },
      ],
    }),
  });
  talk.setConfig({
    ...split(),
    tools: {
      media: {
        models: [
          { provider: "openai", model: "gpt-4o-transcribe", capabilities: ["audio"] },
          {
            provider: "openrouter",
            model: "openai/whisper-large-v3-turbo",
            capabilities: ["audio"],
          },
        ],
        audio: { preferredModel: "openrouter/openai/whisper-large-v3-turbo" },
      },
    },
  });
  await waitForSettled(() => buttonNamed(voiceNotesRow(talk), OPEN_MODELS));
  return talk;
}

describe("voice notes", () => {
  it("tell which provider is not ready and lead to Models", async () => {
    const talk = await renderFallback();
    expect(descriptionOf(voiceNotesRow(talk))).toBe(
      t("talkPage.transcription.providerNotReadyDescription", { provider: "OpenRouter" }),
    );
    press(buttonNamed(voiceNotesRow(talk), OPEN_MODELS));
    expect(talk.settingsAgentSelection.set).toHaveBeenCalledWith("writer");
    expect(talk.navigate).toHaveBeenCalledWith("model-providers", {
      search: "?provider=openrouter&connect=1",
    });
  });

  it("keep the way to Models during a delayed and failed refresh for the same agent", async () => {
    const talk = await renderFallback();
    invalidateModelAuthStatusRequests(talk.gateway.snapshot.client!, "writer");
    const pending = createDeferred<Record<string, unknown>>();
    talk.authStatus.mockClear();
    talk.authStatus.mockImplementation((agentId) =>
      agentId === "writer" ? pending.promise : Promise.resolve(canSetUp("openrouter")),
    );
    window.dispatchEvent(new Event("focus"));
    await waitForSettled(() => expect(talk.authStatus).toHaveBeenCalledWith("writer"));
    buttonNamed(voiceNotesRow(talk), OPEN_MODELS);
    pending.reject(new Error("unavailable"));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    flush();
    buttonNamed(voiceNotesRow(talk), OPEN_MODELS);
  });

  it("are retried without clearing what another agent can set up for calls", async () => {
    let retry = false;
    const pending = createDeferred();
    const talk = await renderReadyTalk({
      schema: TRANSCRIPTION_SCHEMA,
      authStatus: async (agentId) => {
        if (agentId === "ops") return canSetUp("openai");
        if (!retry) throw new Error("unavailable");
        await pending.promise;
        return canSetUp("openrouter");
      },
      ...withTranscription({
        source: "talk",
        keyOwnerAgentId: "ops",
        mediaOwnerAgentId: "writer",
        activeProvider: "openai",
        ready: false,
        providers: [{ id: "openai", label: "OpenAI", configured: false, authRoute: "api-key" }],
        mediaProviders: [{ id: "openrouter", label: "OpenRouter", configured: false }],
      }),
    });
    talk.setConfig({
      ...split("openai"),
      tools: { media: { audio: { preferredModel: "openrouter/whisper" } } },
    });
    await waitForSettled(() => buttonNamed(talk.element, RETRY_VOICE_NOTES));
    expect(descriptionOf(voiceNotesRow(talk))).toBe(t("talkPage.transcription.setupFailed"));
    expect(buttonsNamed(talk.element, OPEN_MODELS)).toHaveLength(1);

    talk.authStatus.mockClear();
    retry = true;
    press(buttonNamed(talk.element, RETRY_VOICE_NOTES));
    const button = buttonNamed(talk.element, RETRY_VOICE_NOTES);
    expect(button.getAttribute("aria-busy")).toBe("true");
    press(button);
    expect(talk.authStatus.mock.calls).toEqual([["writer"]]);
    expect(descriptionOf(voiceNotesRow(talk))).toBe(t("talkPage.transcription.checkingSetup"));
    expect(buttonsNamed(talk.element, OPEN_MODELS)).toHaveLength(1);
    pending.resolve();
    await waitForSettled(() => expect(buttonsNamed(talk.element, OPEN_MODELS)).toHaveLength(2));
  });

  it.each([
    { mediaReady: false, warns: true },
    { mediaReady: true, warns: false },
  ])(
    "check their own provider while calls stream (ready: $mediaReady)",
    async ({ mediaReady, warns }) => {
      const talk = await renderReadyTalk({
        authStatus: () => canSetUp("deepgram"),
        ...withTranscription({
          source: "streaming",
          ready: true,
          activeProvider: "openai",
          providers: [
            { id: "openai", label: "OpenAI", configured: true },
            { id: "deepgram", label: "Deepgram Streaming", configured: !mediaReady },
          ],
          mediaProviders: [{ id: "deepgram", label: "deepgram", configured: mediaReady }],
        }),
      });
      talk.setConfig({ ...split(), tools: voiceNotes("deepgram", "nova-3") });
      expect(descriptionOf(callRow(talk))).toBe(
        t("talkPage.transcription.talkVoiceCall", { provider: "OpenAI" }),
      );
      const row = voiceNotesRow(talk);
      expect(controlText(row)).toContain(
        t(warns ? "talkPage.transcription.providerNotReady" : "talkPage.status.ready"),
      );
      await waitForSettled(() =>
        expect(descriptionOf(row)).toBe(
          warns
            ? t("talkPage.transcription.providerNotReadyDescription", { provider: "Deepgram" })
            : "",
        ),
      );
      expect(buttonsNamed(row, OPEN_MODELS)).toHaveLength(warns ? 1 : 0);
    },
  );

  it("are not checked against providers of an unreported route", async () => {
    const talk = await renderReadyTalk(
      withTranscription({
        ready: true,
        activeProvider: "openai",
        providers: [{ id: "deepgram", label: "Deepgram Streaming", configured: false }],
      }),
    );
    talk.setConfig({ ...split(), tools: voiceNotes("deepgram", "nova-3") });
    expect(controlText(voiceNotesRow(talk))).not.toContain(
      t("talkPage.transcription.providerNotReady"),
    );
  });

  it("do not call an unavailable provider a missing key", async () => {
    const talk = await renderReadyTalk({
      authStatus: () => canSetUp("anthropic"),
      ...withTranscription({
        source: "media-understanding",
        ready: false,
        providers: [{ id: "anthropic", label: "Anthropic", configured: false }],
      }),
    });
    talk.setConfig({ ...split(), tools: voiceNotes("anthropic", "claude-opus-5-5") });
    await waitForSettled(() =>
      expect(descriptionOf(voiceNotesRow(talk))).toBe(
        t("talkPage.transcription.providerNotReadyDescription", { provider: "Anthropic" }),
      ),
    );
  });

  it.each([
    ["deepgram", "nova-3", "Deepgram", "providerKeyOutsideModels"],
    ["xai", "grok", "xAI", "providerSignIn"],
    ["openrouter", "openai/whisper-large-v3-turbo", "OpenRouter", "providerNotReadyDescription"],
  ])("lead to Models only for what can be set up there (%s)", async (id, model, label, hint) => {
    const talk = await renderReadyTalk({
      authStatus: () => ({
        ts: 1,
        providers: [],
        providerCapabilities: [
          { provider: "deepgram", apiKeySupported: true, quickApiKeySetup: false },
          { provider: "xai", apiKeySupported: false, loginOptions: [{ id: "oauth" }] },
          { provider: "openrouter", apiKeySupported: true, quickApiKeySetup: true },
        ],
      }),
      ...withTranscription({
        source: "streaming",
        ready: true,
        activeProvider: "openai",
        providers: [],
        mediaProviders: [{ id, label: id, configured: false }],
      }),
    });
    talk.setConfig({ ...split(), tools: voiceNotes(id, model) });
    await waitForSettled(() =>
      expect(descriptionOf(voiceNotesRow(talk))).toBe(
        t(`talkPage.transcription.${hint}`, { provider: label }),
      ),
    );
    expect(buttonsNamed(voiceNotesRow(talk), OPEN_MODELS)).toHaveLength(id === "deepgram" ? 0 : 1);
  });

  it("refuse a malformed model and keep the preference", async () => {
    const talk = await renderReadyTalk();
    talk.pick(talk.voiceNotesPicker(), "openrouter/");
    expect(talk.patchForm).not.toHaveBeenCalled();
    const invalid = t("talkPage.transcription.invalidModel", { value: "openrouter/" });
    expect(voiceNotesRow(talk).getAttribute("role")).toBe("alert");
    expect(descriptionOf(voiceNotesRow(talk))).toBe(invalid);

    talk.pick(talk.voiceNotesPicker(), "openrouter/openai/whisper-large-v3-turbo");
    expect(talk.patchForm.mock.calls).toEqual([
      [
        ["tools", "media", "models", 0],
        {
          provider: "openrouter",
          model: "openai/whisper-large-v3-turbo",
          capabilities: ["audio"],
        },
      ],
      [["tools", "media", "audio", "preferredModel"], "openrouter/openai/whisper-large-v3-turbo"],
    ]);
    expect(voiceNotesRow(talk).hasAttribute("role")).toBe(false);
    expect(talk.text()).not.toContain(invalid);
    talk.pick(talk.voiceNotesPicker(), "");
    expect(talk.removeFormValue).toHaveBeenCalledWith([
      "tools",
      "media",
      "audio",
      "preferredModel",
    ]);
  });
});

describe("a call, where the gateway cannot store a provider", () => {
  it("falls back when the preferred model for voice notes is not ready", async () => {
    const talk = await renderFallback();
    const row = callRow(talk);
    expect(descriptionOf(row)).toBe(
      t("talkPage.transcription.talkUsesFallback", { provider: "OpenAI" }),
    );
    expect(controlText(row)).toBe(t("talkPage.status.ready"));
  });

  it("uses the model for voice notes", async () => {
    const talk = await renderReadyTalk(
      withTranscription({
        source: "media-understanding",
        ready: true,
        activeProvider: "openai",
        providers: [{ id: "openai", label: "OpenAI", configured: true }],
      }),
    );
    talk.setConfig({ ...split(), tools: voiceNotes("openai", "gpt-4o-transcribe") });
    expect(descriptionOf(callRow(talk))).toBe(t("talkPage.transcription.talkUsesVoiceNotes"));
  });

  it("is ready through a command, without a provider", async () => {
    const talk = await renderReadyTalk(
      withTranscription({ source: "media-understanding", ready: true, providers: [] }),
    );
    talk.setConfig({
      ...split(),
      tools: {
        media: {
          models: [
            {
              type: "cli",
              command: "whisper",
              args: ["{{AttachmentPath}}"],
              capabilities: ["audio"],
            },
          ],
        },
      },
    });
    expect(controlText(callRow(talk))).toBe(t("talkPage.status.ready"));
    expect(descriptionOf(callRow(talk))).toBe(t("talkPage.transcription.talkUsesVoiceNotes"));
  });

  it("does not wait for Models", async () => {
    const talk = await renderReadyTalk({
      authStatus: () => new Promise(() => undefined),
      ...withTranscription({
        source: "streaming",
        ready: true,
        activeProvider: "openai",
        providers: [],
        mediaProviders: [],
      }),
    });
    talk.setConfig(split());
    expect(descriptionOf(callRow(talk))).toBe(
      t("talkPage.transcription.talkVoiceCall", { provider: "OpenAI" }),
    );
  });

  it.each([
    { source: "streaming", activeProvider: "openai", button: "Change" },
    { source: "streaming-auto", activeProvider: "deepgram", button: "Change" },
    { source: "streaming-auto", activeProvider: undefined, button: "Set up" },
  ] as const)(
    "is set in the Voice Call settings, where every streaming key is read ($source, $activeProvider)",
    async ({ source, activeProvider, button }) => {
      const talk = await renderReadyTalk(
        withTranscription({
          source,
          ready: activeProvider !== undefined,
          ...(activeProvider && { activeProvider }),
          providers: [],
          mediaProviders: [],
        }),
      );
      talk.setConfig(split());
      press(buttonNamed(callRow(talk), button));
      expect(talk.navigate).toHaveBeenCalledExactlyOnceWith("plugin-settings", {
        pathname: "/settings/plugins/voice-call",
        search: "",
        hash: "#configuration",
      });
    },
  );

  it("has no other page for a provider that the talk settings name", async () => {
    const talk = await renderReadyTalk(
      withTranscription({
        source: "talk",
        ready: true,
        activeProvider: "deepgram",
        providers: [],
        mediaProviders: [],
      }),
    );
    talk.setConfig(split());
    expect(descriptionOf(callRow(talk))).toBe(
      t("talkPage.transcription.talkUses", { provider: "Deepgram" }),
    );
    expect(callRow(talk).querySelector("button")).toBeNull();
  });

  it("leads to AI Agents when the voice model chose the provider", async () => {
    const talk = await renderReadyTalk(
      withTranscription({
        source: "voice-model",
        ready: true,
        activeProvider: "openai",
        providers: [],
      }),
    );
    talk.setConfig(split());
    press(buttonNamed(callRow(talk), "Change"));
    expect(talk.navigate).toHaveBeenCalledWith("ai-agents", { search: "?section=agents" });
  });
});

describe("the provider of a call", () => {
  const schema = TRANSCRIPTION_SCHEMA;

  it("can only be chosen when the schema of the gateway has it", async () => {
    const talk = await renderReadyTalk();
    talk.setConfig(split());
    expect(talk.transcriptionPicker()).toBeUndefined();
  });

  it("stays editable when the catalog fails", async () => {
    const talk = renderTalk({
      schema,
      catalogRequest: () => Promise.reject(new Error("catalog unavailable")),
    });
    talk.setConfig(split("openai"));
    await waitForSettled(() => expect(talk.text()).toContain("catalog unavailable"));
    const field = document
      .getElementById("talk.transcription.provider")
      ?.querySelector<HTMLInputElement>("input.settings-input");
    expect(field?.value).toBe("openai");
    commit(field, "deepgram");
    expect(talk.patchForm).toHaveBeenCalledWith(PROVIDER_PATH, "deepgram");
  });

  it.each([
    { ready: true, activeProvider: "openai" },
    { ready: true, activeProvider: undefined },
    { ready: false, activeProvider: undefined },
  ])(
    "tells what voice notes come down to ($ready, $activeProvider)",
    async ({ ready, activeProvider }) => {
      const talk = await renderReadyTalk({
        schema,
        ...withTranscription({
          source: "media-understanding",
          ready,
          activeProvider,
          providers: [],
        }),
      });
      for (const provider of ["", "media-understanding"]) {
        talk.setConfig({
          ...split(provider),
          tools: { media: { audio: { preferredModel: "openrouter/whisper" } } },
        });
        expect(options(talk)?.[0]).toMatchObject({
          value: provider,
          description: ready
            ? activeProvider
              ? t("talkPage.transcription.talkUses", { provider: "OpenAI" })
              : t("talkPage.transcription.readyWithoutProvider")
            : t("talkPage.transcription.voiceNotesNotReady"),
        });
      }
    },
  );

  it("has a neutral default until a choice is stored, and retries missing setup details", async () => {
    let known = false;
    const talk = await renderReadyTalk({
      schema,
      snapshot: { hash: "media", config: split("media-understanding") },
      authStatus: () => (known ? canSetUp("deepgram") : { ts: 1, providers: [] }),
      ...withTranscription({
        source: "media-understanding",
        ready: true,
        activeProvider: "openai",
        keyOwnerAgentId: "main",
        providers: [],
        streamingProviders: [
          { id: "deepgram", label: "Deepgram", configured: false, authRoute: "api-key" },
        ],
      }),
    });
    talk.setConfig(split(""));
    expect(options(talk)?.[0]?.description).toBe(t("talkPage.transcription.automaticHint"));
    talk.setConfig(split("deepgram"));
    await waitForSettled(() =>
      expect(descriptionOf(callRow(talk))).toBe(t("talkPage.transcription.setupFailed")),
    );
    known = true;
    press(buttonNamed(callRow(talk), RETRY_DICTATION));
    await waitForSettled(() =>
      expect(descriptionOf(callRow(talk))).toBe(t("talkPage.transcription.checkKey")),
    );
  });

  it.each(["deepgram", undefined])(
    "explains why the gateway cannot choose one (%s)",
    async (activeProvider) => {
      const talk = await renderReadyTalk({
        schema,
        authStatus: () => canSetUp("deepgram"),
        ...withTranscription({
          source: activeProvider ? "streaming" : "streaming-auto",
          keyOwnerAgentId: "main",
          ready: false,
          activeProvider,
          providers: [
            { id: "deepgram", label: "Deepgram", configured: false, authRoute: "api-key" },
          ],
        }),
      });
      talk.setConfig(split());
      await waitForSettled(() =>
        expect(options(talk)?.[0]).toMatchObject({
          value: "",
          description: activeProvider
            ? t("talkPage.transcription.inheritedNotReady", {
                provider: "Deepgram",
                guidance: t("talkPage.transcription.checkKey"),
              })
            : t("talkPage.transcription.noneReady"),
        }),
      );
      if (activeProvider) {
        press(buttonNamed(callRow(talk), OPEN_MODELS));
        expect(talk.navigate).toHaveBeenCalledWith("model-providers", {
          search: "?provider=deepgram&connect=1",
        });
      }
    },
  );

  it("is the one that the gateway resolved, even if its alias is the id of another", async () => {
    const config = split("shared-transcription");
    const talk = await renderReadyTalk({
      schema,
      snapshot: { hash: "collision", config },
      ...withTranscription({
        source: "talk",
        activeProvider: "transcription-alias",
        ready: true,
        providers: [
          { id: "shared-transcription", label: "Direct", configured: false, local: false },
          {
            id: "transcription-alias",
            aliases: ["shared-transcription"],
            label: "Alias",
            configured: true,
            local: true,
          },
        ],
      }),
    });
    talk.setConfig(config);
    expect(options(talk)?.[0]).toMatchObject({
      value: "transcription-alias",
      badgeText: t("talkPage.revamp.groupLocal"),
      description: t("talkPage.status.ready"),
    });
    talk.setConfig(split("media-understanding"));
    talk.pick(talk.transcriptionPicker(), "transcription-alias");
    expect(talk.patchForm).toHaveBeenCalledWith(PROVIDER_PATH, "shared-transcription");
  });

  it("comes with what each one needs, and with the way there", async () => {
    const talk = await renderReadyTalk({
      schema,
      snapshot: { hash: "alias", config: { talk: { transcription: { provider: "KEY-ALIAS" } } } },
      authStatus: () => ({
        ts: 1,
        providers: [],
        providerCapabilities: [
          {
            provider: "keyed",
            apiKeySupported: true,
            quickApiKeySetup: true,
            loginOptions: [{ id: "oauth" }],
          },
          { provider: "no-editor", apiKeySupported: true, quickApiKeySetup: false },
          { provider: "signin", apiKeySupported: false, loginOptions: [{ id: "oauth" }] },
        ],
      }),
      ...withTranscription({
        ready: true,
        activeProvider: "deepgram",
        keyOwnerAgentId: "ops",
        providers: [
          { id: "acme", label: "Acme", local: true, configured: false },
          { id: "other", label: "Other", configured: true },
          {
            id: "deepgram",
            label: "Deepgram",
            aliases: ["deepgram-realtime"],
            selectionId: "deepgram-realtime",
            local: false,
            configured: true,
          },
          {
            id: "keyed",
            aliases: ["key-alias"],
            label: "Keyed",
            apiKeyRequired: true,
            configured: false,
          },
          { id: "no-editor", label: "No Editor", authRoute: "api-key", configured: false },
          { id: "signin", label: "Sign in", configured: false },
        ],
      }),
    });
    talk.setConfig(split("acme"));
    await waitForSettled(() =>
      expect(options(talk)).toMatchObject([
        {
          value: "acme",
          badgeText: t("talkPage.revamp.groupLocal"),
          description: t("talkPage.transcription.localSetup"),
        },
        {
          value: "deepgram",
          badgeText: t("talkPage.revamp.groupCloud"),
          description: t("talkPage.status.ready"),
        },
        { value: "" },
        { value: "media-understanding", label: t("talkPage.transcription.useVoiceNotes") },
        { value: "other", description: t("talkPage.transcription.untested") },
        { value: "keyed", description: t("talkPage.transcription.checkKey") },
        { value: "no-editor", description: t("talkPage.transcription.checkEnvironment") },
        { value: "signin", description: t("talkPage.transcription.checkAuth") },
      ]),
    );
    expect(talk.navigate).not.toHaveBeenCalled();
    press(buttonNamed(callRow(talk), "Open Plugins"));
    expect(talk.navigate).toHaveBeenLastCalledWith("plugin-settings");

    talk.setConfig(split("no-editor"));
    expect(callRow(talk).querySelector("button[appButton]")).toBeNull();

    talk.setConfig(split("signin"));
    press(buttonNamed(callRow(talk), OPEN_MODELS));
    expect(talk.navigate).toHaveBeenLastCalledWith("model-providers", {
      search: "?provider=signin&connect=1",
    });

    talk.setConfig(split("KEY-ALIAS"));
    expect(talk.transcriptionPicker()?.value()).toBe("keyed");
    talk.pick(talk.transcriptionPicker(), "keyed");
    expect(talk.patchForm).not.toHaveBeenCalled();
    press(buttonNamed(callRow(talk), OPEN_MODELS));
    expect(talk.navigate).toHaveBeenLastCalledWith("model-providers", {
      search: "?provider=keyed&connect=1",
    });
    expect(talk.settingsAgentSelection.set).toHaveBeenCalledWith("ops");

    talk.setConfig(split("acme"));
    talk.pick(talk.transcriptionPicker(), "keyed");
    expect(talk.patchForm).toHaveBeenLastCalledWith(PROVIDER_PATH, "KEY-ALIAS");

    talk.setConfig(split(""));
    expect(options(talk)?.[0]?.description).toBe(t("talkPage.transcription.automaticHint"));
    talk.pick(talk.transcriptionPicker(), "deepgram");
    expect(talk.patchForm).toHaveBeenLastCalledWith(PROVIDER_PATH, "deepgram-realtime");

    talk.setConfig(split("missing"));
    expect(options(talk)?.[0]).toMatchObject({
      value: "missing",
      label: "missing",
      description: t("talkPage.transcription.unavailableProvider"),
    });
  });

  it("offers the streaming ones beside voice notes, and is stored or cleared", async () => {
    const talk = await renderReadyTalk({
      schema,
      authStatus: () => ({ ts: 1, providers: [], providerCapabilities: [] }),
      ...withTranscription({
        source: "media-understanding",
        ready: true,
        activeProvider: "openai",
        providers: [{ id: "openai", label: "OpenAI file", configured: true }],
        streamingProviders: [{ id: "openai", label: "OpenAI streaming", configured: false }],
      }),
    });
    talk.setConfig(split());
    await waitForSettled(() =>
      expect(options(talk)?.find(({ value }) => value === "openai")).toMatchObject({
        label: "OpenAI streaming",
        description: t("talkPage.transcription.checkSetup"),
      }),
    );
    talk.pick(talk.transcriptionPicker(), "media-understanding");
    expect(talk.patchForm).toHaveBeenCalledWith(PROVIDER_PATH, "media-understanding");
    talk.pick(talk.transcriptionPicker(), "");
    expect(talk.removeFormValue).toHaveBeenCalledWith(PROVIDER_PATH);
  });
});
