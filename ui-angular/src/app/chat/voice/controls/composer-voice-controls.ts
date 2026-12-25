import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import type { ComposerVoice } from "../session/composer-voice";
import type { RecordingSupport } from "../session/voice-recording";
import { ComposerVoiceButton } from "./dictation-buttons";
import { TalkCameraButton, TalkStopButton } from "./talk-buttons";
import { ChatVoiceStatus } from "./talk-status";
import { TalkVideoPreview } from "./talk-video-preview";
import { voiceStatusLabel } from "./voice-status-text";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * The voice buttons in the footer of a composer, before its send button: the microphone with its
 * menu, and while a Talk is on also its stop button and the camera. The button that starts a Talk is
 * `app-talk-start-button`, which takes the place of the send button.
 *
 * Port of the voice part of ChatRunControls in ui/src/pages/chat/components/chat-composer-controls.tsx.
 */
@Component({
  selector: "app-composer-voice-controls",
  imports: [ComposerVoiceButton, TalkCameraButton, TalkStopButton],
  template: `
    @let dictation = voice().dictation();
    @let picker = mobile() ? undefined : voice().picker();
    @if (dictation || voice().picker()) {
      <app-composer-voice-button
        [connected]="props().connected"
        [disabled]="props().realtimeTalkActive === true || !dictation"
        [dictation]="dictation"
        [picker]="picker"
        [recordingControls]="recordingControls()"
        [recording]="recording()"
        (dictationStart)="dictationStart.emit()"
      />
    }
    @if (talking()) {
      <app-talk-stop-button
        [status]="props().realtimeTalkStatus"
        [inputLevel]="props().realtimeTalkInputLevel"
        (stop)="voice().toggleTalk()"
      />
      @if (!failed() && props().realtimeTalkStatus !== "connecting") {
        <span
          class="sr-only agent-chat__voice-status"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          >{{ statusLabel() }}</span
        >
      }
      @if (props().realtimeTalkVideoCapable && props().onToggleRealtimeCamera) {
        <app-talk-camera-button
          [enabled]="!!props().realtimeTalkVideoStream"
          [disabled]="
            props().realtimeTalkVideoPending ||
            props().realtimeTalkStatus === 'connecting' ||
            failed()
          "
          (toggle)="props().onToggleRealtimeCamera?.()"
        />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerVoiceControls {
  readonly voice = input.required<ComposerVoice>();
  /** On a phone the plus menu has the microphones. */
  readonly mobile = input(false, { transform: flag });
  readonly recordingControls = input<ChatAttachmentControlsProps>();
  readonly recording = input<RecordingSupport>();
  readonly dictationStart = output();

  protected readonly props = computed(() => this.voice().props());
  protected readonly talking = computed(
    () => this.props().realtimeTalkActive === true && !!this.props().onToggleRealtimeTalk,
  );
  protected readonly failed = computed(() => this.props().realtimeTalkStatus === "error");
  protected readonly statusLabel = computed(() =>
    voiceStatusLabel(this.props().realtimeTalkStatus, this.props().realtimeTalkDetail),
  );
}

/**
 * What a Talk says above the composer: that it connects, why it or its camera failed, and that a
 * microphone was replaced.
 */
@Component({
  selector: "app-composer-voice-alerts",
  imports: [ChatVoiceStatus],
  template: `
    @let camera = props().realtimeTalkCameraError === true;
    <app-chat-voice-status
      [status]="camera ? 'error' : props().realtimeTalkStatus"
      [detail]="props().realtimeTalkDetail"
      [useSystemDefaultMicrophone]="props().onUseSystemDefaultMicrophone"
      [dismissible]="!camera && !!props().onDismissRealtimeTalkError"
      (dismissError)="props().onDismissRealtimeTalkError?.()"
    />
    @if (props().realtimeTalkInputNotice; as notice) {
      <app-chat-voice-status
        status="error"
        tone="warning"
        [detail]="notice"
        [dismissible]="!!props().onDismissRealtimeTalkInputNotice"
        (dismissError)="props().onDismissRealtimeTalkInputNotice?.()"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerVoiceAlerts {
  readonly voice = input.required<ComposerVoice>();
  protected readonly props = computed(() => this.voice().props());
}

/** The picture of the camera while a Talk has one. The composer is its frame. */
@Component({
  selector: "app-composer-video-preview",
  imports: [TalkVideoPreview],
  template: `
    @if (props().realtimeTalkVideoStream; as stream) {
      <app-talk-video-preview
        [stream]="stream"
        [canSwitch]="
          (props().realtimeTalkCameraDevices?.length ?? 0) >= 2 && !!props().onSwitchRealtimeCamera
        "
        [pending]="props().realtimeTalkVideoPending === true"
        (switchCamera)="props().onSwitchRealtimeCamera?.()"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerVideoPreview {
  readonly voice = input.required<ComposerVoice>();
  protected readonly props = computed(() => this.voice().props());
}
