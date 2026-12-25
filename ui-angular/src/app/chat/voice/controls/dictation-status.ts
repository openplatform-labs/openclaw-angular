import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { MicrophoneMeterStatus } from "@ui/pages/chat/talk/microphone-meter.ts";
import { createTimeout } from "../../../core/adapters/timers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { VoiceDictation } from "../session/voice-dictation";
import { MicrophoneActivity } from "./microphone-activity";

registerEnglishCatalog(registerChatComposerEnglish);

/** The browser may be asking for the microphone, which the user can miss. */
const PERMISSION_HINT_DELAY_MS = 1_000;

@Component({
  selector: "app-dictation-starting-label",
  imports: [TranslatePipe],
  template: `{{
    (slow() ? "chat.composer.microphoneAccessPending" : "chat.composer.dictationStarting") | t
  }}`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DictationStartingLabel {
  protected readonly slow = signal(false);

  constructor() {
    createTimeout(() => this.slow.set(true), PERMISSION_HINT_DELAY_MS).schedule();
  }
}

/**
 * What a dictation is doing, with the meter of the microphone. It stands in the footer of the composer
 * and draws nothing between two dictations.
 *
 * Port of ui/src/pages/chat/components/composer-dictation-status.tsx.
 */
@Component({
  selector: "app-composer-dictation-status",
  imports: [DictationStartingLabel, MicrophoneActivity, NgTemplateOutlet, TranslatePipe],
  template: `
    <!-- Each phase is an element of its own, so that it is announced. -->
    @switch (phase()) {
      @case ("connecting") {
        <ng-container *ngTemplateOutlet="status; context: { $implicit: 'connecting' }" />
      }
      @case ("listening") {
        <ng-container *ngTemplateOutlet="status; context: { $implicit: 'listening' }" />
      }
      @case ("thinking") {
        <ng-container *ngTemplateOutlet="status; context: { $implicit: 'thinking' }" />
      }
    }
    <ng-template #status let-phase>
      <div
        class="agent-chat__dictation-status"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        [attr.data-transcribing]="phase === 'thinking' ? '' : null"
      >
        <span
          class="agent-chat__dictation-phase"
          [class.agent-chat__dictation-phase--listening]="phase === 'listening'"
          [class.text-shimmer]="phase === 'listening'"
        >
          @if (phase === "connecting") {
            <app-dictation-starting-label />
          } @else {
            {{ labelKey() | t }}
          }
        </span>
        <openclaw-microphone-activity
          [status]="phase"
          [inputLevel]="phase === 'listening' ? state()?.inputLevel : undefined"
        />
      </div>
    </ng-template>
  `,
  styleUrl: "./styles/dictation-status.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerDictationStatus {
  readonly dictation = input<VoiceDictation>();

  protected readonly state = computed(() => this.dictation()?.snapshot());
  protected readonly phase = computed((): MicrophoneMeterStatus | null => {
    const state = this.state();
    if (!state?.active && !state?.transcribing) {
      return null;
    }
    return state.connecting
      ? "connecting"
      : state.finalizing || !state.active
        ? "thinking"
        : "listening";
  });
  protected readonly labelKey = computed(() => {
    const thinking = this.phase() === "thinking";
    if (this.state()?.recordingAudio) {
      return thinking ? "chat.composer.preparingAttachments" : "chat.composer.recordingAudio";
    }
    return thinking ? "chat.composer.dictationFinalizing" : "chat.composer.dictationListening";
  });
}
