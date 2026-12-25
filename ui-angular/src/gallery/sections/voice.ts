import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { loadSettings } from "@ui/app/settings.ts";
import {
  attachChatRealtimePageActions,
  createInitialChatRealtimeState,
} from "@ui/pages/chat/chat-realtime.ts";
import {
  createDirectDictationTextarea,
  DirectDictationControl,
} from "@ui/pages/chat/composer-direct-dictation.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import type { RealtimeTalkConversationEntry } from "@ui/pages/chat/talk/conversation-state.ts";
import { RealtimeTalkLevelSignal } from "@ui/pages/chat/talk/level.ts";
import {
  ChatVoiceStatus,
  ComposerDictationStatus,
  ComposerVoiceButton,
  DictationSendButton,
  DirectDictationControls,
  RealtimeTalkConversation,
  TalkCameraButton,
  TalkStartButton,
  TalkStopButton,
  TalkVideoPreview,
} from "../../app/chat/voice/controls";
import {
  dictationOf,
  type VoiceDictation,
  type VoiceDictationSnapshot,
} from "../../app/chat/voice/session";
import { scriptedVoiceGateway } from "../../app/chat/voice/session/testing/scripted-voice-gateway";
import { storeSignal } from "../../app/core/state/store-signal";
import type { ComposerDictationSnapshot } from "../../app/pages/chat/composer-state/composer-dictation-state";
import { createPaneTalk } from "../../app/pages/chat/pane/pane-talk";
import { InlineAlert } from "../../app/shared/ui/inline-alert";
import { GalleryState } from "../gallery-state";

const SCRIPT = {
  heard: ["Please write", "Please write the release notes", "Please write the release notes."],
  answer: "I will start with the changes of this week.",
};

const steady = (value: number) => {
  const level = new RealtimeTalkLevelSignal();
  level.set(value);
  return level;
};

const IDLE: ComposerDictationSnapshot = {
  active: false,
  connecting: false,
  finalizing: false,
  transcribing: false,
  recordingAudio: false,
  locksComposer: false,
  transcript: "",
  inputLevel: undefined,
  error: null,
  recoveredInsertOffered: false,
  canInsertRecovered: false,
};

const dictation = (state: Partial<VoiceDictationSnapshot> = {}): VoiceDictation => ({
  snapshot: signal({ ...IDLE, ...state }),
  start: () => true,
  finish: async () => true,
  finishForSend: async () => false,
});

/** Opens and closes by itself, with the microphones that it is given. */
const picker = (state: Partial<MicrophonePickerProps>) => {
  const props = signal<MicrophonePickerProps>({
    devices: [
      { deviceId: "studio", label: "Studio microphone" },
      { deviceId: "headset", label: "USB headset with a name that does not fit into the menu" },
    ],
    loading: false,
    open: false,
    selectedDeviceId: "studio",
    voiceActive: false,
    issue: null,
    realtimeStatus: "ready",
    dictationStatus: "ready",
    onOpen: () => props.update((current) => ({ ...current, open: true })),
    onClose: () => props.update((current) => ({ ...current, open: false })),
    onSelect: (selectedDeviceId) => props.update((current) => ({ ...current, selectedDeviceId })),
    ...state,
  });
  return props;
};

const TURNS: readonly RealtimeTalkConversationEntry[] = [
  { id: "1", role: "user", text: "Which release is next?", isStreaming: false },
  {
    id: "2",
    role: "assistant",
    text: "Version 4 comes on Monday. It brings the new composer, voice in every pane and a faster start.",
    isStreaming: false,
  },
  { id: "3", role: "user", text: "Please write the", isStreaming: true },
];

/** Everything here is real apart from the gateway, which hears the sound and answers with a script. */
@Component({
  selector: "gallery-live-voice",
  imports: [
    ChatVoiceStatus,
    ComposerDictationStatus,
    DirectDictationControls,
    InlineAlert,
    RealtimeTalkConversation,
    TalkStartButton,
    TalkStopButton,
    TalkVideoPreview,
  ],
  template: `
    <div class="gallery-voice__live" data-live="dictation">
      <textarea
        #field
        aria-label="Dictated text"
        rows="2"
        (input)="draft.set(field.value)"
      ></textarea>
      @if (error()) {
        <app-inline-alert tone="danger" dismissible (dismiss)="error.set('')">{{
          error()
        }}</app-inline-alert>
      }
      <div class="gallery-voice__row">
        <app-composer-dictation-status [dictation]="status" />
        <span class="gallery-voice__end">
          <app-direct-dictation-controls
            ownerKey="gallery"
            [control]="control"
            [revision]="draft()"
          />
        </span>
      </div>
    </div>
    <div class="gallery-voice__live" data-live="talk">
      <app-realtime-talk-conversation
        [entries]="talk.captions()"
        assistantName="Molty"
        userName="Mira"
      />
      <app-chat-voice-status
        dismissible
        [status]="talk.view().realtimeTalkStatus"
        [detail]="talk.view().realtimeTalkDetail"
        [useSystemDefaultMicrophone]="talk.useSystemMicrophone() ?? undefined"
        (dismissError)="talk.dismissError()"
      />
      <div class="gallery-voice__row">
        <button type="button" (click)="breakTalk()">Break the provider</button>
        <span class="gallery-voice__end">
          @if (talk.view().realtimeTalkActive) {
            <app-talk-stop-button
              [status]="talk.view().realtimeTalkStatus"
              [inputLevel]="talk.view().realtimeTalkInputLevel"
              (stop)="talk.toggle()"
            />
          } @else {
            <app-talk-start-button (start)="talk.toggle()" />
          }
        </span>
      </div>
    </div>
    <div class="gallery-voice__live" data-live="camera">
      <div class="gallery-voice__frame">
        @if (camera(); as stream) {
          <app-talk-video-preview [stream]="stream" />
        }
        <button type="button" (click)="toggleCamera()">Camera</button>
      </div>
    </div>
  `,
  host: { class: "gallery-voice__column" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class LiveVoice {
  protected readonly draft = signal("");
  protected readonly error = signal("");
  protected readonly camera = signal<MediaStream | undefined>(undefined);
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>("field");
  private readonly gateway = scriptedVoiceGateway(SCRIPT);
  protected readonly control = new DirectDictationControl({
    textarea: createDirectDictationTextarea(() => this.field().nativeElement),
    getClient: () => this.gateway.client,
    isConnected: () => true,
    canCommit: () => true,
    onMessage: (text) => this.draft.set(text),
    onError: (text) => this.error.set(text),
    onSubmit: () => this.draft.set(""),
  });
  protected readonly status = dictationOf(
    () => this.control.dictation,
    storeSignal(this.control, () => undefined),
  );
  protected readonly talk;

  constructor() {
    const destroyRef = inject(DestroyRef);
    // SAFETY: the rest of a pane is for a Talk that asks the agent, which the script does not do.
    const state = {
      ...createInitialChatRealtimeState(),
      client: this.gateway.client,
      connected: true,
      settings: loadSettings(),
      sessionKey: "main",
      chatMessages: [],
    } as unknown as Parameters<typeof attachChatRealtimePageActions>[0];
    attachChatRealtimePageActions(
      state,
      () => true,
      () => Promise.reject(new Error("The script has no agent.")),
      () => 1_000,
    );
    this.talk = createPaneTalk(state, destroyRef);
    destroyRef.onDestroy(() => {
      this.talk.stop();
      this.control.dispose();
      this.stopCamera();
    });
  }

  protected breakTalk(): void {
    this.gateway.fail("The provider ended the conversation.");
  }

  protected async toggleCamera(): Promise<void> {
    if (this.camera()) {
      this.stopCamera();
    } else {
      this.camera.set(await navigator.mediaDevices.getUserMedia({ video: true }));
    }
  }

  private stopCamera(): void {
    for (const track of this.camera()?.getTracks() ?? []) {
      track.stop();
    }
    this.camera.set(undefined);
  }
}

/** The voice of the composer in each of its states. */
@Component({
  selector: "gallery-voice",
  imports: [
    ChatVoiceStatus,
    ComposerDictationStatus,
    ComposerVoiceButton,
    DictationSendButton,
    GalleryState,
    LiveVoice,
    RealtimeTalkConversation,
    TalkCameraButton,
    TalkStartButton,
    TalkStopButton,
    TalkVideoPreview,
  ],
  template: `
    <gallery-state label="Footer: idle, offline">
      <div class="gallery-voice__row">
        <app-composer-voice-button [connected]="true" [dictation]="idle" [picker]="closed()" />
        <app-talk-start-button />
      </div>
      <div class="gallery-voice__row">
        <app-composer-voice-button [connected]="false" [dictation]="idle" [picker]="closed()" />
      </div>
    </gallery-state>

    <gallery-state label="Dictation: starting, listening, finishing">
      @for (state of dictations; track $index) {
        <div class="gallery-voice__row">
          <app-composer-dictation-status [dictation]="state" />
          <span class="gallery-voice__end">
            <app-composer-voice-button [connected]="true" [dictation]="state" [picker]="closed()" />
            <app-dictation-send-button [dictation]="state" [send]="nothing" />
          </span>
        </div>
      }
    </gallery-state>

    <gallery-state label="Talk: connecting, listening, thinking, failed">
      @for (status of statuses; track status) {
        <div class="gallery-voice__row" [attr.data-talk]="status">
          <app-composer-voice-button disabled [connected]="true" [dictation]="idle" />
          <app-talk-stop-button [status]="status" [inputLevel]="level" />
          <app-talk-camera-button
            [enabled]="status === 'thinking'"
            [disabled]="status === 'connecting' || status === 'error'"
          />
        </div>
      }
    </gallery-state>

    <gallery-state label="Above the composer">
      <div class="gallery-voice__column">
        <app-chat-voice-status status="connecting" />
        <app-chat-voice-status status="error" detail="Realtime connection closed" dismissible />
        <app-chat-voice-status
          status="error"
          tone="warning"
          detail="Microphone access is blocked. Allow it in the browser and try again."
          dismissible
          [useSystemDefaultMicrophone]="retry"
        />
      </div>
    </gallery-state>

    <gallery-state label="Microphones">
      <div class="gallery-voice__menus">
        @for (menu of menuList; track menu.name) {
          <div class="gallery-voice__row" [attr.data-menu]="menu.name">
            <span>{{ menu.name }}</span>
            <span class="gallery-voice__end">
              <app-composer-voice-button
                [connected]="true"
                [dictation]="idle"
                [picker]="menu.picker()"
              />
            </span>
          </div>
        }
      </div>
    </gallery-state>

    <gallery-state label="What was said">
      <app-realtime-talk-conversation [entries]="turns" assistantName="Molty" userName="Mira" />
    </gallery-state>

    <gallery-state label="Camera">
      <div class="gallery-voice__frame">
        <app-talk-video-preview canSwitch [stream]="noStream" />
      </div>
    </gallery-state>

    <gallery-state label="Live, with a scripted gateway">
      @if (live()) {
        <gallery-live-voice />
      } @else {
        <button type="button" data-start-live (click)="live.set(true)">Start</button>
      }
    </gallery-state>
  `,
  styles: `
    .gallery-voice__row {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      min-height: 40px;
      padding: 4px 8px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--chat-composer-surface);
    }

    .gallery-voice__row + .gallery-voice__row {
      margin-block-start: var(--space-2);
    }

    .gallery-voice__end {
      display: inline-flex;
      gap: var(--space-1);
      align-items: center;
      margin-inline-start: auto;
    }

    .gallery-voice__column,
    .gallery-voice__live {
      display: grid;
      gap: var(--space-2);
    }

    .gallery-voice__live textarea {
      width: 100%;
    }

    .gallery-voice__frame {
      position: relative;
      margin-block-start: 170px;
    }
  `,
  // The rows are drawn by two components.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class VoiceSection {
  protected readonly live = signal(false);
  protected readonly level = steady(0.4);
  protected readonly idle = dictation();
  protected readonly dictations = [
    dictation({ active: true, connecting: true, locksComposer: true }),
    dictation({ active: true, locksComposer: true, inputLevel: steady(0.6) }),
    dictation({ active: true, finalizing: true, locksComposer: true }),
    dictation({ active: true, recordingAudio: true, locksComposer: true, inputLevel: steady(0) }),
  ];
  protected readonly statuses = ["connecting", "listening", "thinking", "error"] as const;
  protected readonly turns = TURNS;
  protected readonly noStream = new MediaStream();
  protected readonly nothing = () => undefined;
  protected readonly retry = async () => undefined;
  protected readonly closed = picker({ onOpen: () => undefined });
  protected readonly menuList = [
    { name: "ready", picker: picker({}) },
    { name: "loading", picker: picker({ loading: true, devices: [] }) },
    { name: "blocked", picker: picker({ devices: [], issue: "permission-blocked" }) },
    { name: "unsupported", picker: picker({ devices: [], issue: "list-unsupported" }) },
    { name: "busy", picker: picker({ issue: "busy", voiceActive: true }) },
    {
      name: "setup",
      picker: picker({
        realtimeStatus: "unavailable",
        dictationStatus: "checking",
        onOpenTalkSettings: () => undefined,
      }),
    },
    {
      name: "key",
      picker: picker({
        realtimeStatus: "unavailable",
        dictationStatus: "unavailable",
        apiKeyProviders: { talk: "openai", dictation: "openai" },
        onConfigureApiKey: () => undefined,
        onStartTalk: () => undefined,
      }),
    },
  ];
}
