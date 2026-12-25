import { ChangeDetectionStrategy, Component, input, untracked } from "@angular/core";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import { createDirectDictation, type DirectDictationOwner } from "../session/direct-dictation";
import type { RecordingSupport } from "../session/voice-recording";
import { ComposerVoiceButton, DictationSendButton } from "./dictation-buttons";

/**
 * Dictation into a text field that has no session yet, as on the page for a new one. While the
 * microphone is on, the send button of the page makes room for the one here.
 *
 * Port of ui/src/pages/chat/components/direct-dictation-view.tsx.
 */
@Component({
  selector: "app-direct-dictation-controls",
  imports: [ComposerVoiceButton, DictationSendButton],
  template: `
    @if (state.voice(); as current) {
      <app-composer-voice-button
        [connected]="current.voice.connected"
        [disabled]="current.voice.disabled"
        [dictation]="state.dictation"
        [picker]="current.voice.microphonePicker"
        [idleLabel]="idleLabel()"
        [recordingControls]="recordingControls()"
        [recording]="recording()"
        (dictationStart)="current.voice.onDirectDictationStart()"
      />
      <app-dictation-send-button [dictation]="state.dictation" [send]="send" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DirectDictationControls {
  readonly control = input.required<DirectDictationOwner>();
  readonly ownerKey = input.required<string>();
  readonly inputDeviceId = input<string>();
  readonly idleLabel = input<string>();
  readonly recordingControls = input<ChatAttachmentControlsProps>();
  readonly recording = input<RecordingSupport>();
  /** Changes when the page does, for what the control reads by itself. */
  readonly revision = input<unknown>();

  protected readonly state = createDirectDictation({
    control: this.control,
    ownerKey: this.ownerKey,
    inputDeviceId: this.inputDeviceId,
    revision: this.revision,
  });

  /** Keeps the submission that belongs to the draft of the click. */
  protected get send(): (event: Event) => void {
    return untracked(this.state.voice)?.onSubmit ?? (() => undefined);
  }
}
