import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { VoiceDictation, VoiceRecording } from "../session/voice-dictation";
import type { RecordingSupport } from "../session/voice-recording";
import { MicrophonePicker } from "./microphone-picker";

registerEnglishCatalog(registerChatComposerEnglish);

/** The arrow for the list of microphones appears after the same time. */
const HOVER_DELAY_MS = 250;

/**
 * The microphone button of a composer. It starts a dictation, or a recording where the model hears
 * those itself, and ends it again. The same button stays, so that a second tap reaches it. The list
 * of microphones is beside it when `picker` is given.
 *
 * Port of renderComposerVoiceButtonSolid in ui/src/pages/chat/components/chat-composer-controls.tsx.
 */
@Component({
  selector: "app-composer-voice-button",
  imports: [IconDirective, MicrophonePicker, Tooltip, TranslatePipe],
  template: `
    @let active = state()?.active === true;
    @let label = this.label();
    @let text = label.text ?? (label.key | t);
    <button
      #button
      type="button"
      class="chat-send-btn"
      [class.chat-send-btn--dictating]="active"
      [class.chat-send-btn--voice]="!active"
      [disabled]="blocked()"
      [attr.aria-disabled]="state()?.finalizing === true"
      [attr.aria-label]="text"
      [appTooltip]="text"
      [appTooltipOptions]="tooltip"
      (click)="toggle($event)"
    >
      <svg [appIcon]="active ? icons.stop : icons.mic"></svg>
    </button>
    @if (picker(); as picker) {
      <app-microphone-picker [picker]="picker" />
    }
  `,
  styleUrl: "./styles/voice-buttons.css",
  // The frame of the composer places and sizes the buttons by their classes.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-talk-control",
    "[class.chat-talk-control--holding]": "state()?.locksComposer === true",
    "[style.--chat-microphone-reveal-delay]": "revealDelay",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerVoiceButton {
  readonly connected = input.required<boolean>();
  readonly disabled = input(false, { transform: flag });
  readonly dictation = input<VoiceDictation>();
  /** Left out on a phone, where the menu of the plus button has the microphones. */
  readonly picker = input<MicrophonePickerProps>();
  /** Instead of "Dictation" while nothing is on. */
  readonly idleLabel = input<string>();
  /** Where a recording is attached. Left out where nothing can be. */
  readonly recordingControls = input<ChatAttachmentControlsProps>();
  readonly recording = input<RecordingSupport>();
  /** In the click, before the dictation starts and the field loses its selection. */
  readonly dictationStart = output();

  protected readonly icons = { mic: iconFor("mic"), stop: iconFor("stop") };
  protected readonly tooltip = { delay: HOVER_DELAY_MS, describe: false };
  protected readonly revealDelay = `${HOVER_DELAY_MS}ms`;
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>("button");
  protected readonly state = computed(() => this.dictation()?.snapshot());
  private readonly config = subscribableSignal(
    () => this.recordingControls()?.uploadConfig,
    ({ current }) => current.audioRecordingsEnabled === true && current.uploadsEnabled,
    { equal: Object.is },
  );
  private readonly record = computed((): VoiceRecording | undefined => {
    const controls = this.recordingControls();
    const recording = this.recording();
    return controls &&
      !controls.imagesOnly &&
      !controls.suggestionComposer &&
      this.config() &&
      recording?.supported &&
      recording.revision
      ? { controls, revision: recording.revision }
      : undefined;
  });
  protected readonly label = computed((): { key: string; text?: string } => {
    const state = this.state();
    if (state?.active) {
      return {
        key: state.recordingAudio
          ? "chat.composer.stopRecording"
          : "chat.composer.dictationStopAndKeep",
      };
    }
    return this.record()
      ? { key: "chat.composer.recordAudio" }
      : { key: "chat.composer.dictationCapability", text: this.idleLabel() };
  });
  protected readonly blocked = computed(() => {
    const controls = this.record()?.controls;
    return (
      !this.state()?.active &&
      (!this.connected() ||
        this.disabled() ||
        controls?.disabled === true ||
        controls?.cameraActive === false)
    );
  });

  focus(options?: FocusOptions): void {
    this.button().nativeElement.focus(options);
  }

  protected toggle(event: MouseEvent): void {
    event.preventDefault();
    const dictation = untracked(this.dictation);
    const state = untracked(this.state);
    if (!state?.active) {
      const recording = untracked(this.record);
      this.dictationStart.emit();
      dictation?.start(recording);
    } else if (!state.finalizing) {
      void dictation?.finish();
    }
  }
}

/**
 * Sends the draft with what is being dictated. It takes the place of the send button while the
 * microphone is on.
 *
 * Port of ComposerDictationSendAction in ui/src/pages/chat/components/chat-composer-controls.tsx.
 */
@Component({
  selector: "app-dictation-send-button",
  imports: [IconDirective, Tooltip, TranslatePipe],
  template: `
    @if (dictation().snapshot(); as state) {
      @if (state.active) {
        @let label = "chat.runControls.send" | t;
        <button
          type="button"
          class="chat-send-btn chat-send-btn--send chat-send-btn--dictation-commit"
          [disabled]="state.recordingAudio && (state.connecting || state.finalizing)"
          [attr.aria-disabled]="state.finalizing"
          [attr.aria-label]="label"
          [appTooltip]="label"
          [appTooltipOptions]="{ describe: false }"
          (click)="finish($event)"
        >
          <svg [appIcon]="arrow"></svg>
        </button>
      }
    }
  `,
  styleUrl: "./styles/voice-buttons.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationSendButton {
  readonly dictation = input.required<VoiceDictation>();
  /**
   * Sends the draft once the dictation is in it. Read in the click: a draft that takes its place
   * meanwhile is not sent.
   */
  readonly send = input.required<(event: Event) => void>();
  protected readonly arrow = iconFor("arrowUp");

  protected async finish(event: MouseEvent): Promise<void> {
    const dictation = untracked(this.dictation);
    const send = untracked(this.send);
    const { connecting, finalizing, recordingAudio } = untracked(dictation.snapshot);
    if (finalizing || (connecting && recordingAudio)) {
      return;
    }
    if (await dictation.finishForSend()) {
      send(event);
    }
  }
}
