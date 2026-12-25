import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  signal,
  viewChild,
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
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { storeSignal } from "../../../../core/state/store-signal";
import { createPaneTalk } from "../../../../pages/chat/pane/pane-talk";
import {
  ComposerDictationStatus,
  ComposerVideoPreview,
  ComposerVoiceAlerts,
  ComposerVoiceControls,
  DirectDictationControls,
  TalkStartButton,
} from "../../controls";
import { type ComposerVoice, type ComposerVoiceProps, dictationOf } from "../../session";

/** A composer with the voice of a pane, on the connection of the application. */
@Component({
  selector: "app-voice-fixture-composer",
  imports: [
    ComposerDictationStatus,
    ComposerVideoPreview,
    ComposerVoiceAlerts,
    ComposerVoiceControls,
    DirectDictationControls,
    TalkStartButton,
  ],
  template: `
    <textarea #field aria-label="Message" rows="2" (input)="draft.set(field.value)"></textarea>
    <p role="alert">{{ error() }}</p>
    <div class="row" data-part="dictation">
      <app-composer-dictation-status [dictation]="status" />
      <app-direct-dictation-controls
        ownerKey="fixture"
        [control]="control"
        [revision]="revision()"
      />
    </div>
    <app-composer-voice-alerts [voice]="voice" />
    <div class="row" data-part="talk">
      <app-composer-video-preview [voice]="voice" />
      <app-composer-voice-controls [voice]="voice" />
      @if (!talk.view().realtimeTalkActive) {
        <app-talk-start-button (start)="voice.toggleTalk()" />
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
      max-width: 640px;
      padding: 16px;
    }

    .row {
      display: flex;
      position: relative;
      align-items: center;
      gap: 8px;
      min-height: 40px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class VoiceFixtureComposer {
  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>("field");
  protected readonly draft = signal("");
  protected readonly error = signal("");
  protected readonly control = new DirectDictationControl({
    textarea: createDirectDictationTextarea(() => this.field().nativeElement),
    getClient: () => this.gateway.snapshot.client,
    isConnected: () => this.gateway.snapshot.phase === "connected",
    canCommit: () => true,
    onMessage: (text) => this.draft.set(text),
    onError: (text) => this.error.set(text),
    onSubmit: () => undefined,
  });
  protected readonly status = dictationOf(
    () => this.control.dictation,
    storeSignal(this.control, () => undefined),
  );
  private readonly connection = storeSignal(this.gateway, () => undefined);
  protected readonly revision = computed(() => {
    this.connection();
    return [this.draft()];
  });
  protected readonly talk;
  protected readonly voice: ComposerVoice;

  constructor() {
    const destroyRef = inject(DestroyRef);
    // SAFETY: the rest of a pane is for a Talk that asks the agent, which the checks do not do.
    const state = {
      ...createInitialChatRealtimeState(),
      client: this.gateway.snapshot.client,
      connected: true,
      settings: loadSettings(),
      sessionKey: "agent:main:voice",
      chatMessages: [],
    } as unknown as Parameters<typeof attachChatRealtimePageActions>[0];
    attachChatRealtimePageActions(
      state,
      () => true,
      () => Promise.reject(new Error("The fixture has no agent.")),
      () => 1_000,
    );
    const talk = createPaneTalk(state, destroyRef);
    this.talk = talk;
    this.voice = {
      props: computed((): ComposerVoiceProps => ({
        ...talk.view(),
        connected: true,
        sending: false,
        submitDisabledReason: null,
        gatewayClient: state.client,
        onToggleRealtimeTalk: () => void talk.toggle(),
        onToggleRealtimeCamera: () => void talk.toggleCamera(),
        onSwitchRealtimeCamera: () => void talk.switchCamera(),
        onDismissRealtimeTalkError: () => talk.dismissError(),
        onUseSystemDefaultMicrophone: talk.useSystemMicrophone() ?? undefined,
      })),
      dictation: signal(undefined),
      picker: signal(undefined),
      canStartTalk: signal(true),
      toggleTalk: () => void talk.toggle(),
    };
    destroyRef.onDestroy(() => {
      talk.stop();
      this.control.dispose();
    });
  }
}

/** Test support only: the composer, and a way to leave it while it listens. See voice.mjs. */
@Component({
  selector: "app-voice-browser-fixture",
  imports: [VoiceFixtureComposer],
  template: `
    <button type="button" (click)="open.set(!open())">{{ open() ? "Leave" : "Come back" }}</button>
    @if (open() && ready()) {
      <app-voice-fixture-composer />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class VoiceBrowserFixture {
  readonly routeId = input.required<string>();
  protected readonly open = signal(true);
  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  private connected = false;
  /** Since the first connection, whose client the composer keeps. */
  protected readonly ready = storeSignal(
    this.gateway,
    () => (this.connected ||= this.gateway.snapshot.phase === "connected"),
  );
}
