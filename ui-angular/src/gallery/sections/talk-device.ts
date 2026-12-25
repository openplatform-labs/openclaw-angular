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
} from "@angular/core";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type {
  NativeDeviceSettingsCapability,
  NativeDeviceSettingsSnapshot,
} from "@ui/app/native-device-settings.ts";
import type { UiSettings } from "@ui/app/settings-contract.ts";
import {
  createIosNativeDeviceSettingsSnapshot,
  createNativeDeviceSettingsSnapshot,
} from "@ui/test-helpers/native-device-settings.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { SettingsService } from "../../app/core/settings/settings.service";
import { TalkChimesSection } from "../../app/pages/config/talk-device";
import { DeviceVoiceSection } from "../../app/pages/config/talk-device/device-voice-section";
import { wakeWordsOf } from "../../app/pages/config/talk-device/wake-words";
import { WakeWordsEditor } from "../../app/pages/config/talk-device/wake-words-editor";
import { SettingsPage } from "../../app/shared/settings-kit/settings-page";
import { GalleryState } from "../gallery-state";

type Snapshot = NativeDeviceSettingsSnapshot;
type Voice = Snapshot["voice"];
type Answer = "accept" | "hold" | string;

const forever = () => new Promise<never>(() => undefined);

/** The app around the page. It accepts a change, never answers, or refuses with a reason. */
function nativeApp(initial: Snapshot | null, answer: Answer = "accept") {
  const listeners = new Set<(snapshot: Snapshot) => void>();
  let snapshot = initial;
  const app = {
    get snapshot() {
      return snapshot;
    },
    initialSnapshot: initial ? Promise.resolve(initial) : forever(),
    subscribe(listener: (snapshot: Snapshot) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async set(key: string, value: unknown, settled?: (error?: Error) => void) {
      if (answer === "hold") return forever();
      if (answer !== "accept") return settled?.(new Error(answer));
      await new Promise((resolve) => setTimeout(resolve, 700));
      const next = structuredClone(snapshot)!;
      const name = key.replace("voice.", "");
      if (name === "microphone") next.voice.microphone!.selectedId = value as string | null;
      else if (name === "locale.primary") next.voice.locale!.primary = value as string;
      else if (name === "locale.additional") next.voice.locale!.additional = value as string[];
      else Object.assign(next.voice, { [name]: value });
      snapshot = next;
      settled?.();
      listeners.forEach((listener) => listener(next));
    },
    openPanel: () => undefined,
  };
  // SAFETY: the voice settings use these members only.
  return app as unknown as NativeDeviceSettingsCapability;
}

function mac(voice: Partial<Voice> = {}): Snapshot {
  const snapshot: Snapshot = createNativeDeviceSettingsSnapshot();
  Object.assign(snapshot.voice, voice);
  return snapshot;
}

function iphone(): Snapshot {
  const snapshot = createIosNativeDeviceSettingsSnapshot();
  Object.assign(snapshot.voice, {
    talkStartChimeEnabled: true,
    talkEndChimeEnabled: true,
    talkReplyChimeEnabled: true,
    talkReplyChimeAvailable: false,
  });
  return snapshot;
}

const languages = {
  primary: "en-US",
  additional: ["de-DE", "ko-KR"],
  available: [
    { id: "en-US", name: "English (United States)" },
    { id: "de-DE", name: "German (Germany)" },
    { id: "ko-KR", name: "한국어 (대한민국)" },
    { id: "fr-FR", name: "French (France)" },
  ],
};

type WordsAnswers = {
  readonly read?: () => Promise<unknown>;
  readonly write?: () => Promise<unknown>;
  readonly connected?: boolean;
};

const WORDS = ["openclaw", "hey molty"];

function gateway({ read, write, connected = true }: WordsAnswers = {}) {
  const listeners = new Set<() => void>();
  let words: readonly string[] = WORDS;
  const client = {
    async request(method: string, params: { triggers?: readonly string[] }) {
      if (method === "voicewake.get") return read ? read() : { triggers: words };
      if (write) return write();
      await new Promise((resolve) => setTimeout(resolve, 700));
      words = (params.triggers ?? []).map((word) => word.trim()).filter(Boolean);
      return { triggers: words };
    },
  };
  const store = {
    connection: { gatewayUrl: "wss://gateway.example.test" },
    snapshot: {
      client,
      phase: connected ? "connected" : "reconnecting",
      hello: { auth: { role: "operator", scopes: ["operator.admin"] } },
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    drop() {
      store.snapshot = { ...store.snapshot, phase: "reconnecting" };
      listeners.forEach((listener) => listener());
    },
  };
  return store;
}

const failing = (message: string) => () =>
  Promise.reject(new GatewayRequestError({ code: "UNAVAILABLE", message }));

/** Reads the words, then types. The owner is the one that the editor of the page uses. */
function typed(answers: WordsAnswers, then?: (store: ReturnType<typeof gateway>) => void) {
  const store = gateway(answers);
  // SAFETY: the wake words read the address, client, phase and hello, and subscribe.
  const words = wakeWordsOf(store as unknown as ApplicationContext["gateway"]);
  const close = words.open();
  setTimeout(() => {
    words.edit("openclaw\nhey molty\nwake up, lobster");
    close();
    then?.(store);
  });
  return store;
}

function failedTwice() {
  let reads = 0;
  return () => ((reads += 1) === 1 ? failing("The Gateway is starting.")() : forever());
}

@Component({
  selector: "gallery-talk-part",
  imports: [NgComponentOutlet, SettingsPage],
  template: `
    <app-settings-page>
      <ng-container [ngComponentOutlet]="part()" [ngComponentOutletInjector]="injector()" />
    </app-settings-page>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TalkPart {
  readonly part = input.required<Type<unknown>>();
  readonly native = input<NativeDeviceSettingsCapability>();
  readonly gateway = input<object>();
  /** Clicked once everything stands, to show what follows. */
  readonly press = input<readonly string[]>([]);
  readonly choose = input<readonly (readonly [row: string, label: string])[]>([]);

  private readonly parent = inject(Injector);
  protected readonly injector = computed(() =>
    Injector.create({
      parent: this.parent,
      providers: [
        {
          provide: APPLICATION_CONTEXT,
          useValue: { nativeDeviceSettings: this.native() ?? null, gateway: this.gateway() },
        },
      ],
    }),
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() =>
      setTimeout(() => {
        for (const selector of this.press()) {
          host.querySelector<HTMLElement>(selector)?.click();
        }
        for (const [row, value] of this.choose()) {
          host
            .querySelector(`[id="${row}"] cds-select`)
            ?.dispatchEvent(
              new CustomEvent("cds-select-selected", { bubbles: true, detail: { value } }),
            );
        }
      }, 100),
    );
  }
}

@Component({
  selector: "gallery-talk-device",
  imports: [GalleryState, SettingsPage, TalkChimesSection, TalkPart],
  template: `
    <gallery-state label="In the Mac app: every setting, and a chosen language">
      <gallery-talk-part [part]="voice" [native]="apps.mac" />
    </gallery-state>
    <gallery-state label="In the iPhone app, with its chimes, in a live talk">
      <gallery-talk-part [part]="voice" [native]="apps.iphone" />
    </gallery-state>
    <gallery-state label="The app has not answered yet">
      <gallery-talk-part [part]="voice" [native]="apps.silent" />
    </gallery-state>
    <gallery-state label="No voice wake, and a microphone that is not connected">
      <gallery-talk-part [part]="voice" [native]="apps.missing" />
    </gallery-state>
    <gallery-state label="Saving: two switches and the microphone, still open for changes">
      <gallery-talk-part
        [part]="voice"
        [native]="apps.saving"
        [press]="[
          '[id=&quot;device.voice.wakeEnabled&quot;]',
          '[id=&quot;device.voice.sendChime&quot;]',
        ]"
        [choose]="[['device.voice.microphone', 'Built-in Microphone']]"
      />
    </gallery-state>
    <gallery-state label="The app refused a language">
      <gallery-talk-part
        [part]="voice"
        [native]="apps.refusing"
        [choose]="[['device.voice.locale.primary', 'French (France)']]"
      />
    </gallery-state>
    <gallery-state label="Wake words: saved">
      <gallery-talk-part [part]="words" [gateway]="gateways.saved" />
    </gallery-state>
    <gallery-state label="Wake words: loading">
      <gallery-talk-part [part]="words" [gateway]="gateways.loading" />
    </gallery-state>
    <gallery-state label="Wake words: not available with this connection">
      <gallery-talk-part [part]="words" [gateway]="gateways.offline" />
    </gallery-state>
    <gallery-state label="Wake words: not loaded">
      <gallery-talk-part [part]="words" [gateway]="gateways.unread" />
    </gallery-state>
    <gallery-state label="Wake words: loading again">
      <gallery-talk-part
        [part]="words"
        [gateway]="gateways.rereading"
        [press]="['.actions button']"
      />
    </gallery-state>
    <gallery-state label="Wake words: saving">
      <gallery-talk-part [part]="words" [gateway]="gateways.saving" />
    </gallery-state>
    <gallery-state label="Wake words: not saved">
      <gallery-talk-part [part]="words" [gateway]="gateways.refused" />
    </gallery-state>
    <gallery-state label="Wake words: not saved, connection lost">
      <gallery-talk-part [part]="words" [gateway]="gateways.lost" />
    </gallery-state>
    <gallery-state label="Chimes of this browser, live">
      <app-settings-page><app-talk-chimes-section [splitMode]="false" /></app-settings-page>
    </gallery-state>
    <gallery-state label="Chimes of this browser, split">
      <app-settings-page><app-talk-chimes-section [splitMode]="true" /></app-settings-page>
    </gallery-state>
  `,
  providers: [
    {
      provide: SettingsService,
      useFactory: () => {
        const settings = signal<Partial<UiSettings>>({
          talkChimeStart: true,
          talkChimeEnd: false,
          talkChimeReply: true,
        });
        return {
          settings,
          patch: (patch: Partial<UiSettings>) =>
            settings.update((current) => ({ ...current, ...patch })),
        };
      },
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TalkDeviceGallery {
  protected readonly voice = DeviceVoiceSection;
  protected readonly words = WakeWordsEditor;
  protected readonly apps = {
    mac: nativeApp(mac({ locale: languages })),
    iphone: nativeApp(iphone()),
    silent: nativeApp(null),
    missing: nativeApp(
      mac({
        supported: false,
        microphone: {
          selectedId: "AppleUSBAudioEngine:Example:Podcast Microphone:1420000:1",
          devices: [{ id: "builtin", name: "Built-in Microphone" }],
        },
        locale: { ...languages, additional: [] },
      }),
    ),
    saving: nativeApp(mac(), "hold"),
    refusing: nativeApp(
      mac({ locale: languages }),
      "On-device speech recognition for this language is not installed on this Mac.",
    ),
  };
  protected readonly gateways = {
    saved: gateway(),
    loading: gateway({ read: forever }),
    offline: gateway({ connected: false }),
    unread: gateway({ read: failing("The Gateway is starting.") }),
    rereading: gateway({ read: failedTwice() }),
    saving: typed({ write: forever }),
    refused: typed({ write: failing("The disk of the Gateway is full.") }),
    lost: typed({ write: forever }, (store) => store.drop()),
  };
}
