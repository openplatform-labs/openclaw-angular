import type { TalkCatalogResult } from "@openclaw/gateway-protocol";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  choose,
  controlText,
  descriptionOf,
  rowTitled,
  textOf,
} from "../security/testing/settings-rows";
import {
  commit,
  realtime,
  renderReadyTalk,
  renderTalk,
  type RenderedTalk,
  type TalkOptions,
} from "./testing/render-talk";

const ACTIVE_VOICES = ["", "cove", "spruce", "custom-voice"];
const DEFAULT_VOICES = ["", "marin", "custom-voice"];
const customVoice = { provider: "openai", speakerVoice: "custom-voice" };

function expectVoices(talk: RenderedTalk, options: string[], unsupported: boolean): void {
  expect(talk.voiceOptions()).toEqual(options);
  expect(talk.text().includes(t("talkPage.voice.unsupportedDefault"))).toBe(unsupported);
}

const waitForVoices = (...args: Parameters<typeof expectVoices>) =>
  waitForSettled(() => expectVoices(...args));

const focusWindow = () => window.dispatchEvent(new Event("focus"));

it("commits provider-local model ids without qualifying them", async () => {
  const talk = await renderReadyTalk({
    providerOption: { models: ["gpt-live", "gpt-realtime"] },
  });
  talk.pick(talk.modelPicker(), "gpt-realtime");
  expect(talk.patchForm).toHaveBeenCalledWith(realtime("model"), "gpt-realtime");
});

it.each([
  ["gpt-live", true],
  [" GPT-LIVE-test-canary ", true],
  ["gpt-liveish", false],
] as const)("shows the GPT-Live hint only for the exact family: %s", async (model, showsHint) => {
  const talk = await renderReadyTalk({ model });
  expect(talk.text().includes(t("talkPage.gptLive.hint"))).toBe(showsHint);
  if (showsHint) {
    const row = rowTitled(talk.element, "GPT-Live");
    expect(descriptionOf(row)).toContain("Released browser/Gateway-owned WebRTC");
    expect(controlText(row)).toBe("Ready");
  }
});

it.each([
  ["model", "gpt-live-1-codex", "spruce", ["arbor", "spruce"]],
  ["provider", "gpt-live-private-example", null, ["other-voice"]],
] satisfies [string, string, string | null, string[]][])(
  "resolves the voices of the %s",
  async (kind, model, speakerVoice, voices) => {
    const talk = await renderReadyTalk({
      model,
      speakerVoice,
      provider: kind === "model" ? "openai" : "other",
      providerOption:
        kind === "model"
          ? { voicesByModel: { [model]: voices } }
          : { id: "other", voices, activeVoices: ["active-only"], modelFamilySettings: undefined },
    });
    expect(talk.voiceOptions()).toEqual(["", ...voices]);
    if (kind === "provider") {
      expect(talk.text()).not.toContain(t("talkPage.gptLive.hint"));
    }
  },
);

it("shows the route of the gateway under the provider only when the catalog reports one", async () => {
  const withRoute = await renderReadyTalk({
    providerOption: { authRoute: "chatgpt-sign-in" },
    model: null,
    defaultModel: "gpt-live-1-codex",
  });
  expect(withRoute.text()).toContain(`${t("talkPage.provider.routeSignIn")} · gpt-live-1-codex`);
});

it("keeps the line of the route empty without one", async () => {
  const { text } = await renderReadyTalk();
  expect(text()).not.toContain(t("talkPage.provider.routeSignIn"));
  expect(text()).not.toContain(t("talkPage.provider.routeApiKey"));
});

it("edits an unlisted provider while the catalog has others", async () => {
  const talk = renderTalk({ provider: "acme-voice" });
  await waitForSettled(() =>
    expect(talk.liveProviderPicker()?.options().length).toBeGreaterThan(2),
  );
  const field = talk.element.querySelector<HTMLInputElement>(
    '[id="talk.realtime.provider"] input[aria-label="Provider"]',
  );
  expect(field?.value).toBe("acme-voice");
  commit(field, "acme-next");
  expect(talk.patchForm).toHaveBeenCalledWith(realtime("provider"), "acme-next");
});

it("opens a field for another provider, until one of the list is chosen", async () => {
  const talk = await renderReadyTalk();
  const field = () =>
    talk.element.querySelector<HTMLInputElement>(
      'app-talk-live-voice input[aria-label="Provider"]',
    );
  expect(field()).toBeNull();
  talk.pick(talk.liveProviderPicker(), "\0custom");
  expect(field()?.value).toBe("openai");
  expect(talk.patchForm).not.toHaveBeenCalled();
  expect(document.querySelectorAll('[id="talk.realtime.provider"]')).toHaveLength(1);
  talk.pick(talk.liveProviderPicker(), "xai");
  expect(field()).toBeNull();
  expect(talk.patchForm).toHaveBeenCalledWith(realtime("provider"), "xai");
});

it("keeps model and voice editable when the catalog cannot list them", async () => {
  const talk = renderTalk({ provider: "acme-voice", model: "acme-1" });
  await waitForSettled(() => expect(talk.field("Model")?.value).toBe("acme-1"));
  commit(talk.field("Model"), "acme-2");
  expect(talk.patchForm).toHaveBeenCalledWith(realtime("model"), "acme-2");
  commit(talk.field("Speaker voice"), "river");
  expect(talk.patchForm).toHaveBeenCalledWith(realtime("speakerVoice"), "river");
});

it("offers an unlisted model through an entry of its own", async () => {
  const talk = await renderReadyTalk();
  expect(
    talk
      .modelPicker()
      ?.options()
      .map(({ label }) => label),
  ).toContain(t("talkPage.model.custom"));
  talk.pick(talk.modelPicker(), "brand-new-model");
  expect(talk.patchForm).toHaveBeenCalledWith(realtime("model"), "brand-new-model");
});

it("removes every stored voice of the provider for its default", async () => {
  const talk = await renderReadyTalk({ speakerVoice: "marin", openAIProviderModel: "any" });
  choose(rowTitled(talk.element, "Speaker voice"), "");
  expect(talk.removeFormValue.mock.calls.map(([path]) => path.join("."))).toEqual([
    "talk.realtime.speakerVoice",
    "talk.realtime.speakerVoiceId",
    "talk.realtime.providers.openai.speakerVoice",
    "talk.realtime.providers.openai.voice",
  ]);
});

it("keeps line breaks in the instructions", async () => {
  const talk = await renderReadyTalk();
  talk.setRealtime({ mode: "realtime", instructions: "Answer briefly.\nUse Spanish." });
  const editor = talk.element.querySelector<HTMLTextAreaElement>(
    `textarea[aria-label="${t("talkPage.revamp.instructions")}"]`,
  );
  expect(editor?.value).toBe("Answer briefly.\nUse Spanish.");
  commit(editor, "Answer briefly.\nUse French.");
  expect(talk.patchForm).toHaveBeenCalledWith(
    realtime("instructions"),
    "Answer briefly.\nUse French.",
  );
});

it("saves a number, goes back to the default and marks what is out of range", async () => {
  const talk = await renderReadyTalk();
  const label = t("talkPage.revamp.threshold");
  commit(talk.field(label), "0.25");
  expect(talk.patchForm).toHaveBeenCalledExactlyOnceWith(realtime("vadThreshold"), 0.25);
  commit(talk.field(label), "2");
  expect(talk.patchForm).toHaveBeenCalledOnce();
  expect(talk.field(label)?.getAttribute("aria-invalid")).toBe("true");
  expect(talk.field(label)?.value).toBe("2");
  commit(talk.field(label), "");
  expect(talk.removeFormValue).toHaveBeenCalledExactlyOnceWith(realtime("vadThreshold"));
  expect(talk.field(label)?.hasAttribute("aria-invalid")).toBe(false);
});

describe("the catalog", () => {
  it("stays on the page during a reload and after a failure comes back with the focus", async () => {
    const initial = createDeferred<TalkCatalogResult>();
    const refresh = createDeferred();
    const talk = renderTalk({
      catalogRequest: (index, catalog) =>
        index === 1 ? initial.promise : index === 2 ? catalog : refresh.promise.then(() => catalog),
    });
    expect(talk.text()).toContain(t("common.loading"));
    initial.reject(new Error("catalog temporarily unavailable"));
    await waitForSettled(() => expect(talk.text()).toContain(t("talkPage.status.unavailable")));
    expect(talk.text()).toContain("catalog temporarily unavailable");
    expect(talk.text()).not.toContain(t("talkPage.status.unavailableHint"));
    expect(talk.field("Model")?.value).toBe("gpt-realtime-2.1");

    focusWindow();
    await waitForSettled(() => expect(talk.modelPicker()).toBeDefined());
    expect(talk.catalogRequest).toHaveBeenCalledTimes(2);

    const picker = talk.modelPicker();
    focusWindow();
    await talk.catalogCalls(3);
    expect(talk.modelPicker()).toBe(picker);
    expect(controlText(rowTitled(talk.element, "Hearing and voice"))).toBe("OpenAI · Ready");
    refresh.resolve();
    await talk.catalogRequest.mock.results[2]?.value;
  });

  it("of a retired connection reaches neither the page nor what a change removes", async () => {
    const old = createDeferred();
    const current = createDeferred();
    const talk = renderTalk({
      defaultModel: "realtime-model",
      transport: "provider-websocket",
      catalogRequest: (index, catalog) =>
        (index === 1 ? old.promise : current.promise).then<TalkCatalogResult>(() => ({
          ...catalog,
          realtime: {
            ...catalog.realtime,
            providers: catalog.realtime.providers.map((provider) =>
              provider.id === "openai"
                ? {
                    ...provider,
                    label: index === 1 ? "Old provider" : "Current provider",
                    transports: index === 1 ? ["webrtc"] : ["provider-websocket"],
                  }
                : provider,
            ),
          },
        })),
    });
    await talk.catalogCalls(1);
    talk.setConnection(true, "wss://replacement.example.test");
    await talk.catalogCalls(2);
    current.resolve();
    await waitForSettled(() => expect(talk.text()).toContain("Current provider"));
    old.resolve();
    await talk.catalogRequest.mock.results[0]?.value;
    flush();
    expect(talk.text()).not.toContain("Old provider");
    talk.pick(talk.liveProviderPicker(), "openai");
    expect(talk.removeFormValue).not.toHaveBeenCalledWith(realtime("transport"));
  });

  it("is not asked for after the page is gone", async () => {
    const talk = await renderReadyTalk();
    talk.fixture.destroy();
    focusWindow();
    talk.setRevision({ hash: "another" });
    expect(talk.catalogRequest).toHaveBeenCalledOnce();
  });
});

describe("the default model", () => {
  const reset = (options: TalkOptions = {}) =>
    renderReadyTalk({ defaultModel: "gpt-realtime-2.1", model: null, ...options });

  it("counts as stored once the gateway has another revision", async () => {
    const hashCatalog = createDeferred();
    const talk = await reset({
      activeVoiceSelectionPolicy: "allowlist-default",
      snapshot: { hash: null, configRevisionHash: "revision-1" },
      catalogRequest: (index, catalog) =>
        index === 3 ? hashCatalog.promise.then(() => catalog) : catalog,
    });
    talk.setRealtime(customVoice);
    expectVoices(talk, ACTIVE_VOICES, true);

    talk.setRealtime({ ...customVoice, model: "gpt-realtime-2.1" });
    expectVoices(talk, DEFAULT_VOICES, false);

    talk.pick(talk.modelPicker(), "");
    talk.setRealtime(customVoice);
    expectVoices(talk, DEFAULT_VOICES, false);

    focusWindow();
    await talk.catalogCalls(2);
    await waitForVoices(talk, DEFAULT_VOICES, false);

    talk.setRevision({ configRevisionHash: "revision-2" });
    await talk.catalogCalls(3);
    focusWindow();
    await talk.catalogCalls(4);
    await waitForVoices(talk, ACTIVE_VOICES, true);
    hashCatalog.resolve();
    await talk.catalogRequest.mock.results[2]?.value;
    flush();
    expectVoices(talk, ACTIVE_VOICES, true);
    expect(talk.catalogRequest).toHaveBeenCalledTimes(4);
  });

  it("stays asked for without revisions, until one comes after a reconnect", async () => {
    const talk = await reset({
      activeVoiceSelectionPolicy: "allowlist-default",
      snapshot: { hash: null, configRevisionHash: null },
    });
    talk.pick(talk.modelPicker(), "");
    talk.setRealtime(customVoice);

    focusWindow();
    await talk.catalogCalls(2);
    await waitForVoices(talk, DEFAULT_VOICES, false);

    talk.setConnection(false);
    talk.setRevision({ hash: "hash-3" });
    talk.setConnection(true);
    await talk.catalogCalls(3);
    await waitForVoices(talk, ACTIVE_VOICES, true);
  });

  it("is over after another model, another provider or another gateway", async () => {
    const talk = await reset({
      voicesByModel: {
        "gpt-realtime-2.1": ["marin"],
        "gpt-realtime-alt": ["verse"],
      },
    });
    talk.pick(talk.modelPicker(), "");
    talk.pick(talk.modelPicker(), "gpt-realtime-alt");
    talk.setRealtime({ provider: "openai", model: "gpt-realtime-alt" });
    expect(talk.voiceOptions()).toEqual(["", "verse"]);

    talk.pick(talk.modelPicker(), "");
    talk.pick(talk.liveProviderPicker(), "xai");
    talk.setRealtime({ provider: "xai" });
    expect(talk.voiceOptions()).toEqual(["", "xai-active"]);

    talk.pick(talk.modelPicker(), "");
    expect(talk.voiceOptions()).toEqual(["", "ara"]);
    talk.setConnection(true, "wss://replacement.example.test");
    await talk.catalogCalls(2);
    await waitForSettled(() => expect(talk.voiceOptions()).toEqual(["", "xai-active"]));
  });
});

describe("the transport", () => {
  const rejected: TalkOptions = {
    model: "gpt-realtime-2.1",
    consultRouting: "force-agent-consult",
    aliases: ["openai-voice"],
    provider: "openai-voice",
  };
  it.each([
    [
      "relay consult",
      { consultRouting: " Force-Agent-Consult ", transports: ["gateway-relay"] },
      "consultRouting",
    ],
    [
      "another provider",
      { provider: "xai", transport: "provider-websocket", consultRouting: "force-agent-consult" },
      null,
    ],
    [
      "automatic provider",
      { activeProvider: "openai", provider: null, transports: ["gateway-relay"] },
      null,
    ],
    [
      "refused by the family",
      {
        ...rejected,
        transport: "provider-websocket",
        transports: ["provider-websocket", "gateway-relay"],
      },
      "transport",
      " GPT-LIVE-test-canary ",
    ],
    [
      "refused by the provider",
      { ...rejected, transport: "gateway-relay", transports: ["webrtc"] },
      "transport",
      " GPT-LIVE-test-canary ",
    ],
  ] satisfies [string, TalkOptions, string | null, string?][])(
    "after another model: %s",
    async (_name, options, removed, model = "gpt-live-test-canary") => {
      const talk = await renderReadyTalk(options);
      talk.pick(talk.modelPicker(), model);
      expect(talk.patchForm).toHaveBeenCalledWith(realtime("model"), model);
      expect(talk.removeFormValue.mock.calls).toEqual(removed ? [[realtime(removed)]] : []);
    },
  );

  it.each([
    [
      "without a family",
      {
        transport: "provider-websocket",
        transports: ["provider-websocket", "gateway-relay"],
        providerOption: { modelFamilySettings: undefined },
      },
      null,
      ["transport", "consultRouting"],
    ],
    [
      "GPT-Live from the provider's own entry",
      {
        consultRouting: "force-agent-consult",
        defaultModel: "gpt-realtime-2.1",
        openAIProviderModel: "gpt-live-test-canary",
        transports: ["gateway-relay", "webrtc"],
      },
      "consultRouting",
      ["transport"],
    ],
    ["refused by the provider", { transports: ["webrtc"] }, "transport", []],
  ] satisfies [string, TalkOptions, string | null, string[]][])(
    "after another provider: %s",
    async (_name, options, removed, retained) => {
      const talk = await renderReadyTalk({ provider: "xai", ...options });
      talk.pick(talk.liveProviderPicker(), "openai");
      expect(talk.patchForm).toHaveBeenCalledWith(realtime("provider"), "openai");
      if (removed) {
        expect(talk.removeFormValue).toHaveBeenCalledWith(realtime(removed));
      }
      for (const field of retained) {
        expect(talk.removeFormValue).not.toHaveBeenCalledWith(realtime(field));
      }
    },
  );

  it("becomes the relay for a provider that has no other", async () => {
    const talk = await renderReadyTalk({ transport: null });
    talk.pick(talk.liveProviderPicker(), "xai");
    expect(talk.patchForm.mock.calls).toEqual([
      [realtime("provider"), "xai"],
      [realtime("transport"), "gateway-relay"],
    ]);
  });
});

it("tells what a provider is good for", async () => {
  const talk = await renderReadyTalk({ providerOption: { configured: false } });
  expect(
    talk
      .liveProviderPicker()
      ?.options()
      .map(({ label, description }) => [label, description]),
  ).toEqual([
    ["Auto (OpenAI)", undefined],
    ["OpenAI", "Ready"],
    ["xAI", "Configured"],
    ["Custom…", undefined],
  ]);
  expect(textOf(rowTitled(talk.element, "Hearing and voice"))).toContain("OpenAI · Ready");
});
