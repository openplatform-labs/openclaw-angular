import { By } from "@angular/platform-browser";
import type { TalkCatalogResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { expect, vi } from "vitest";
import { SelectPicker } from "../../../../shared/select/select-picker";
import { flush, waitForSettled } from "../../../agents/state/testing/page-root";
import { optionsOf, rowTitled, selectIn, textOf } from "../../security/testing/settings-rows";
import { publishConfigSource } from "../../shell/testing/config-page-fixture";
import { renderConfigSection } from "../../shell/testing/config-section-fixture";
import { TalkSection } from "../talk.section";

type Realtime = TalkCatalogResult["realtime"]["providers"][number];
type Answer = Record<string, unknown> | Promise<Record<string, unknown>>;

export type TalkOptions = {
  readonly saving?: boolean;
  /** Without admin rights the gateway does not show the configuration. */
  readonly scopes?: readonly string[];
  readonly schema?: unknown;
  readonly speakerVoice?: string | null;
  readonly providerOption?: Partial<Realtime>;
  readonly catalogRequest?: (
    index: number,
    catalog: TalkCatalogResult,
  ) => Promise<TalkCatalogResult> | TalkCatalogResult;
  readonly snapshot?: {
    hash?: string | null;
    configRevisionHash?: string | null;
    config?: Record<string, unknown>;
  };
  readonly activeProvider?: string | null;
  readonly activeVoiceSelectionPolicy?: "allowlist-default";
  readonly aliases?: string[];
  readonly consultRouting?: string | null;
  readonly defaultModel?: string;
  readonly model?: string | null;
  readonly openAIProviderModel?: string;
  readonly provider?: string | null;
  readonly transport?: string | null;
  readonly transports?: TalkCatalogResult["transports"];
  readonly voicesByModel?: Record<string, string[]>;
  readonly authStatus?: (agentId: string) => Answer;
};

/** The schema of a gateway that lets the talk page choose what transcribes a call. */
export const TRANSCRIPTION_SCHEMA = {
  properties: { talk: { properties: { transcription: { properties: { provider: {} } } } } },
};

function talkCatalog(options: TalkOptions): TalkCatalogResult {
  const defaultModel = options.defaultModel ?? "gpt-live-test-canary";
  return {
    modes: ["realtime"],
    transports: ["gateway-relay", "webrtc"],
    brains: ["agent-consult"],
    speech: { providers: [] },
    transcription: { providers: [] },
    realtime: {
      ready: true,
      activeProvider: options.activeProvider ?? "openai",
      providers: [
        {
          id: "openai",
          label: "OpenAI",
          configured: true,
          aliases: options.aliases ?? [],
          models: [defaultModel],
          voices: ["marin"],
          activeVoices: ["cove", "spruce"],
          activeVoiceSelectionPolicy: options.activeVoiceSelectionPolicy,
          voicesByModel: options.voicesByModel,
          modelFamilySettings: {
            family: "gpt-live",
            unlistedModelVoices: "active",
            unsupportedTransports: ["provider-websocket"],
            gatewayRelayHandlesAgentConsult: true,
            hint: {
              titleKey: "talkPage.gptLive.title",
              descriptionKey: "talkPage.gptLive.hint",
              readyKey: "talkPage.gptLive.ready",
            },
          },
          transports: options.transports ?? ["gateway-relay"],
          defaultModel,
          ...options.providerOption,
        },
        {
          id: "xai",
          label: "xAI",
          configured: true,
          aliases: [],
          models: ["grok-voice"],
          voices: ["ara"],
          activeVoices: ["xai-active"],
          transports: ["gateway-relay"],
          defaultModel: "grok-voice",
        },
      ],
    },
  };
}

/** Test support only. The talk section on a gateway and a configuration that a test changes. */
export function renderTalk(options: TalkOptions = {}) {
  const catalog = talkCatalog(options);
  let catalogRequests = 0;
  const catalogRequest = vi.fn(async (_method: string, _params: unknown) => {
    catalogRequests += 1;
    return (await options.catalogRequest?.(catalogRequests, catalog)) ?? catalog;
  });
  const authStatus = vi.fn(
    async (agentId: string): Promise<Record<string, unknown>> =>
      (await options.authStatus?.(agentId)) ?? { ts: 0, providers: [] },
  );
  const client = {
    request: async (method: string, params: Record<string, unknown>): Promise<unknown> => {
      switch (method) {
        case "talk.catalog":
          return catalogRequest(method, params);
        case "models.authStatus":
          return authStatus(String(params["agentId"]));
        case "voicewake.get":
          return { triggers: [] };
        default:
          throw new Error(`Unexpected request ${method}`);
      }
    },
  };
  const hello = gatewayHelloForMethods(["talk.catalog", "models.authStatus"], options.scopes);
  const { gateway, publish } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      // SAFETY: the page only sends requests.
      client: client as unknown as GatewayBrowserClient,
      phase: "connected",
      hello,
      assistantAgentId: "main",
      sessionKey: "main",
    }),
  );
  gateway.connection.gatewayUrl = "wss://gateway.example.test";

  const form: Record<string, unknown> = {
    talk: {
      realtime: {
        provider: options.provider === undefined ? "openai" : options.provider,
        ...(options.model !== null && { model: options.model ?? "gpt-realtime-2.1" }),
        transport: options.transport === undefined ? "gateway-relay" : options.transport,
        consultRouting: options.consultRouting,
        speakerVoice: options.speakerVoice,
        ...(options.openAIProviderModel && {
          providers: { openai: { model: options.openAIProviderModel } },
        }),
      },
    },
  };
  const snapshot = { hash: "hash", ...options.snapshot };
  const patchForm = vi.fn<(path: readonly (string | number)[], value: unknown) => void>();
  const removeFormValue = vi.fn<(path: readonly (string | number)[]) => void>();
  const runtimeConfig = {
    canSet: true,
    state: {
      connected: true,
      configForm: form,
      configSnapshot: snapshot,
      configSchema: options.schema ?? {},
      configSaving: options.saving ?? false,
    },
    patchForm,
    removeFormValue,
  };
  const navigate = vi.fn();
  const settingsAgentSelection = { state: { selectedId: "main" }, set: vi.fn() };
  const { element, fixture } = renderConfigSection(TalkSection, {
    pageId: "talk",
    context: {
      gateway,
      runtimeConfig,
      navigate,
      settingsAgentSelection,
      nativeDeviceSettings: null,
      agents: {
        state: {
          agentsList: {
            defaultId: "main",
            agents: [
              { id: "main", name: "Main" },
              { id: "helper", name: "Helper" },
            ],
          },
        },
      },
    },
  });

  /** The pickers of one part of the page. */
  const pickers = (part: string): SelectPicker[] =>
    fixture.debugElement
      .queryAll(By.css(`${part} openclaw-select-picker`))
      .map((picker): SelectPicker => picker.componentInstance);
  const pickerNamed = (part: string, label: string) =>
    pickers(part).find((picker) => picker.label() === label);

  return {
    element,
    fixture,
    client,
    gateway,
    navigate,
    settingsAgentSelection,
    patchForm,
    removeFormValue,
    catalogRequest,
    authStatus,
    /** Another configuration, as if someone edited it. */
    setConfig(config: Record<string, unknown>): void {
      runtimeConfig.state.configForm = config;
      publishConfigSource(runtimeConfig);
    },
    setRealtime(realtime: Record<string, unknown>): void {
      this.setConfig({ talk: { realtime } });
    },
    setRevision(next: { hash?: string | null; configRevisionHash?: string | null }): void {
      Object.assign(snapshot, next);
      publishConfigSource(runtimeConfig);
    },
    setConnection(connected: boolean, gatewayUrl = gateway.connection.gatewayUrl): void {
      gateway.connection.gatewayUrl = gatewayUrl;
      publish({
        ...gateway.snapshot,
        phase: connected ? "connected" : "reconnecting",
        hello: connected ? hello : null,
      });
      flush();
    },
    /** The model of a live call. */
    modelPicker: () => pickerNamed("app-talk-live-voice", t("talkPage.model.title")),
    liveProviderPicker: () => pickerNamed("app-talk-live-voice", t("talkPage.provider.title")),
    speechPicker: () => pickerNamed("app-talk-split-voice", t("talkPage.provider.title")),
    transcriptionPicker: () => pickerNamed("app-talk-transcription", t("talkPage.provider.title")),
    voiceNotesPicker: () =>
      pickerNamed("app-talk-transcription", t("talkPage.transcription.modelTitle")),
    agentPicker: () => pickerNamed("app-talk-agent-settings", t("talkPage.revamp.agent")),
    pick(picker: SelectPicker | undefined, value: string): void {
      expect(picker).toBeDefined();
      picker?.valueChange.emit(value);
      flush();
    },
    voiceOptions: () =>
      optionsOf(rowTitled(element, t("talkPage.voice.title"))).map(({ value }) => value),
    field: (label: string) =>
      element.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`),
    mode: () => selectIn(rowTitled(element, t("talkPage.revamp.mode"))),
    text: () => textOf(element) ?? "",
    catalogCalls: (count: number) =>
      waitForSettled(() => expect(catalogRequest).toHaveBeenCalledTimes(count)),
  };
}

export type RenderedTalk = ReturnType<typeof renderTalk>;

/** With the catalog on the page. */
export async function renderReadyTalk(options: TalkOptions = {}): Promise<RenderedTalk> {
  const talk = renderTalk(options);
  await waitForSettled(() => expect(talk.modelPicker()).toBeDefined());
  return talk;
}

/** Leaves a field with another text in it. */
export function commit(
  field: HTMLInputElement | HTMLTextAreaElement | null | undefined,
  value: string,
): void {
  if (!field) throw new Error("There is no such field");
  field.value = value;
  field.dispatchEvent(new Event("change", { bubbles: true }));
  flush();
}

export const realtime = (field: string) => ["talk", "realtime", field];
