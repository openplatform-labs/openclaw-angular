import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  type Type,
  ViewEncapsulation,
} from "@angular/core";
import type { TalkCatalogResult } from "@openclaw/gateway-protocol";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { TalkAgentSettings } from "../../app/pages/config/talk/talk-agent-settings";
import { TalkLiveVoice } from "../../app/pages/config/talk/talk-live-voice";
import { TalkModeSection } from "../../app/pages/config/talk/talk-mode-section";
import {
  createTalkSettings,
  TALK_SETTINGS,
  type TalkContext,
} from "../../app/pages/config/talk/talk-settings";
import { TalkSplitVoice } from "../../app/pages/config/talk/talk-split-voice";
import { TalkTranscription } from "../../app/pages/config/talk/talk-transcription";
import { SettingsPage } from "../../app/shared/settings-kit/settings-page";
import { GalleryState } from "../gallery-state";

type Config = Record<string, unknown>;
type Path = readonly (string | number)[];
type Answer = "ready" | "loading" | "failed" | "offline";

type Demo = {
  readonly config: Config;
  readonly catalog?: Partial<TalkCatalogResult>;
  readonly answer?: Answer;
  readonly setup?: "known" | "failed";
  readonly saving?: boolean;
  /** Leaves out what an older gateway cannot store. */
  readonly older?: boolean;
};

const forever = () => new Promise<never>(() => undefined);

const failing = (message: string) =>
  Promise.reject(new GatewayRequestError({ code: "UNAVAILABLE", message }));

const catalog: TalkCatalogResult = {
  modes: ["realtime", "stt-tts", "transcription"],
  transports: ["gateway-relay", "webrtc"],
  brains: ["agent-consult"],
  realtime: {
    ready: true,
    activeProvider: "openai",
    providers: [
      {
        id: "openai",
        label: "OpenAI",
        configured: true,
        models: ["gpt-live-1", "gpt-realtime-2.1"],
        defaultModel: "gpt-realtime-2.1",
        voices: ["marin", "cedar"],
        activeVoices: ["cove", "spruce"],
        transports: ["gateway-relay", "webrtc"],
        authRoute: "chatgpt-sign-in",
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
      },
      {
        id: "google",
        label: "Google",
        configured: false,
        models: ["gemini-live"],
        defaultModel: "gemini-live",
        voices: ["Puck"],
        transports: ["gateway-relay"],
      },
    ],
  },
  transcription: {
    ready: true,
    activeProvider: "deepgram",
    source: "talk",
    keyOwnerAgentId: "main",
    mediaOwnerAgentId: "main",
    providers: [
      { id: "deepgram", label: "Deepgram", configured: true, local: false },
      { id: "whisper-local", label: "Whisper", configured: false, local: true },
      { id: "openai", label: "OpenAI", configured: false, local: false, authRoute: "api-key" },
    ],
    mediaProviders: [
      { id: "openrouter", label: "OpenRouter", configured: false },
      { id: "openai", label: "OpenAI", configured: true },
    ],
  },
  speech: {
    ready: true,
    activeProvider: "elevenlabs",
    providers: [
      { id: "elevenlabs", label: "ElevenLabs", configured: true },
      { id: "microsoft", label: "Microsoft", configured: false },
    ],
  },
};

const voiceNotes = (provider: string, model: string) => ({
  media: {
    models: [{ provider, model, capabilities: ["audio"] }],
    audio: { preferredModel: `${provider}/${model}` },
  },
});

/** The settings page and the gateway around the parts. What someone changes is kept. */
function createDemo({ config, catalog: changes, answer, setup, saving, older }: Demo) {
  const form = signal(config);
  const change = (path: Path, write: (node: Config, key: string) => void) => {
    const next = structuredClone(form());
    let node: Config = next;
    for (const key of path.slice(0, -1)) node = (node[key] ??= {}) as Config;
    write(node, String(path.at(-1)));
    form.set(next);
  };
  const client = {
    request(method: string) {
      if (method === "talk.catalog") {
        if (answer === "loading") return forever();
        if (answer === "failed") return failing("The Gateway is starting.");
        return Promise.resolve({ ...catalog, ...changes });
      }
      if (setup === "failed") return failing("The Gateway is starting.");
      return Promise.resolve({
        ts: 1,
        providers: [],
        providerCapabilities: [
          { provider: "openrouter", apiKeySupported: true, quickApiKeySetup: true },
          { provider: "openai", apiKeySupported: true, quickApiKeySetup: true },
        ],
      });
    },
  };
  const runtimeConfig = {
    get state() {
      return { configForm: form(), configSnapshot: { hash: "demo", config } };
    },
    subscribe: () => () => undefined,
    patchForm: (path: Path, value: unknown) => change(path, (node, key) => (node[key] = value)),
    removeFormValue: (path: Path) => change(path, (node, key) => delete node[key]),
  };
  // SAFETY: the talk settings use these members only.
  const context = {
    basePath: "",
    navigate: () => undefined,
    settingsAgentSelection: { set: () => undefined },
    agents: {
      state: {
        agentsList: {
          defaultId: "main",
          agents: [
            { id: "main", name: "Molty" },
            { id: "ops", name: "Operations" },
          ],
        },
      },
      subscribe: () => () => undefined,
    },
    gateway: {
      connection: { gatewayUrl: "wss://gateway.example.test" },
      snapshot: {
        client,
        phase: answer === "offline" ? "reconnecting" : "connected",
        assistantAgentId: "main",
        hello: { auth: { role: "operator", scopes: ["operator.admin"] } },
      },
      subscribe: () => () => undefined,
    },
    runtimeConfig,
  } as unknown as TalkContext;
  return createTalkSettings(context, {
    configObject: form,
    mutationDisabled: () => saving === true || answer === "offline",
    configProps: () => ({
      schema: older
        ? {}
        : {
            properties: {
              talk: { properties: { transcription: { properties: { provider: {} } } } },
            },
          },
      loading: false,
      saving: saving === true,
      applying: false,
      configReadAccess: "available",
    }),
  });
}

@Component({
  selector: "gallery-talk-settings-part",
  imports: [NgComponentOutlet, SettingsPage],
  template: `
    <div class="talk-page">
      <app-settings-page>
        @for (part of parts(); track part) {
          <ng-container
            [ngComponentOutlet]="part"
            [ngComponentOutletInjector]="injector()"
            [ngComponentOutletInputs]="inputsOf(part)"
          />
        }
      </app-settings-page>
    </div>
  `,
  styleUrl: "../../app/pages/config/talk/talk.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TalkParts {
  readonly parts = input.required<readonly Type<unknown>[]>();
  readonly demo = input.required<Demo>();
  /** Clicked once everything stands, to show what follows. */
  readonly press = input<string>();
  /** Put into the field of this name, as if someone had typed it. */
  readonly type = input<readonly [selector: string, value: string]>();

  private readonly parent = inject(Injector);
  protected readonly injector = computed(() => {
    const demo = this.demo();
    return Injector.create({
      parent: this.parent,
      providers: [{ provide: TALK_SETTINGS, useFactory: () => createDemo(demo) }],
    });
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() =>
      setTimeout(() => {
        const press = this.press();
        if (press) host.querySelector<HTMLElement>(press)?.click();
        const [selector, value] = this.type() ?? [];
        const field = selector ? host.querySelector<HTMLInputElement>(selector) : null;
        if (!field || value === undefined) return;
        field.value = value;
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }, 200),
    );
  }

  protected readonly inputsOf = (part: Type<unknown>) =>
    part === TalkTranscription ? { callRows: true, voiceNotes: true } : {};
}

@Component({
  selector: "gallery-talk-settings",
  imports: [GalleryState, TalkParts],
  template: `
    <gallery-state label="Live: ready, with the settings of a call">
      <gallery-talk-settings-part [parts]="all" [demo]="demos.live" press="summary" />
    </gallery-state>
    <gallery-state label="Live: loading">
      <gallery-talk-settings-part [parts]="call" [demo]="demos.loading" />
    </gallery-state>
    <gallery-state label="Live: the providers could not be loaded">
      <gallery-talk-settings-part [parts]="call" [demo]="demos.failed" />
    </gallery-state>
    <gallery-state label="Live: no connection">
      <gallery-talk-settings-part [parts]="call" [demo]="demos.offline" />
    </gallery-state>
    <gallery-state label="Live: saving">
      <gallery-talk-settings-part [parts]="call" [demo]="demos.saving" />
    </gallery-state>
    <gallery-state label="Live: a provider and a voice that the Gateway does not list">
      <gallery-talk-settings-part [parts]="[live]" [demo]="demos.unlisted" />
    </gallery-state>
    <gallery-state label="Live: a number out of range">
      <gallery-talk-settings-part
        [parts]="[live]"
        [demo]="demos.live"
        press="summary"
        [type]="['input[type=number]', '2']"
      />
    </gallery-state>
    <gallery-state label="Speech to text and voice">
      <gallery-talk-settings-part [parts]="split" [demo]="demos.split" />
    </gallery-state>
    <gallery-state label="Speech to text: the chosen provider needs a key">
      <gallery-talk-settings-part [parts]="[transcription]" [demo]="demos.key" />
    </gallery-state>
    <gallery-state label="Speech to text: the setup could not be checked">
      <gallery-talk-settings-part [parts]="[transcription]" [demo]="demos.unchecked" />
    </gallery-state>
    <gallery-state label="Speech to text: an older Gateway, set in the Voice Call settings">
      <gallery-talk-settings-part [parts]="[transcription]" [demo]="demos.older" />
    </gallery-state>
    <gallery-state label="Voice: a command, with its arguments">
      <gallery-talk-settings-part [parts]="[voice]" [demo]="demos.command" />
    </gallery-state>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TalkSettingsGallery {
  protected readonly live = TalkLiveVoice;
  protected readonly transcription = TalkTranscription;
  protected readonly voice = TalkSplitVoice;
  protected readonly call = [TalkModeSection, TalkLiveVoice];
  protected readonly all = [TalkModeSection, TalkAgentSettings, TalkLiveVoice];
  protected readonly split = [
    TalkModeSection,
    TalkAgentSettings,
    TalkTranscription,
    TalkSplitVoice,
  ];

  protected readonly demos = {
    live: this.realtime(),
    loading: { ...this.realtime(), answer: "loading" },
    failed: { ...this.realtime(), answer: "failed" },
    offline: { ...this.realtime(), answer: "offline" },
    saving: { ...this.realtime(), saving: true },
    unlisted: {
      config: {
        talk: { realtime: { provider: "acme-voice", model: "acme-1", speakerVoice: "river" } },
      },
    },
    split: this.recorded("deepgram"),
    key: this.recorded("openai"),
    unchecked: { ...this.recorded("openai"), setup: "failed" },
    older: {
      ...this.recorded(),
      older: true,
      catalog: { transcription: { ready: false, source: "streaming-auto", providers: [] } },
    },
    command: {
      config: {
        talk: {
          realtime: { mode: "stt-tts" },
          provider: "tts-local-cli",
          providers: { "tts-local-cli": { command: "say", args: ["--voice", "", "{{Text}}"] } },
        },
      },
    },
  } satisfies Record<string, Demo>;

  private realtime(): Demo {
    return {
      config: {
        talk: {
          realtime: {
            mode: "realtime",
            provider: "openai",
            model: "gpt-live-1",
            speakerVoice: "marin",
            vadThreshold: 0.5,
            instructions: "Answer briefly.\nUse Spanish.",
          },
        },
      },
    };
  }

  private recorded(provider?: string): Demo {
    return {
      config: {
        talk: {
          realtime: { mode: "stt-tts" },
          transcription: { provider },
          provider: "elevenlabs",
          providers: { elevenlabs: {} },
          silenceTimeoutMs: 1700,
          interruptOnSpeech: true,
        },
        tools: voiceNotes("openrouter", "openai/whisper-large-v3-turbo"),
      },
    };
  }
}
