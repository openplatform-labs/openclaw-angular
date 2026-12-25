import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { isRealtimeTalkMicrophoneIssueMessage } from "@ui/pages/chat/talk/input.ts";
import type { RealtimeTalkStatus } from "@ui/pages/chat/talk/session.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { voiceStatusLabel } from "./voice-status-text";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * Says above the composer that a Talk connects, what it waits for, or why it failed. It draws nothing
 * while the Talk works, because the composer shows that itself.
 *
 * Port of ChatVoiceStatus in ui/src/pages/chat/components/chat-voice-activity.tsx.
 */
@Component({
  selector: "app-chat-voice-status",
  imports: [CdsButton, InlineAlert, TranslatePipe],
  template: `
    @if (pending()) {
      <app-inline-alert class="agent-chat__talk-status" tone="info">{{ label() }}</app-inline-alert>
    } @else if (status() === "error" && detail()) {
      <app-inline-alert
        class="agent-chat__composer-alert"
        [tone]="shownTone()"
        [dismissible]="dismissible()"
        [dismissLabel]="'chat.composer.dismissVoiceInputError' | t"
        (dismiss)="dismissError.emit()"
      >
        {{ detail() }}
        @if (useSystemDefaultMicrophone(); as retry) {
          <cds-button data-alert-action kind="tertiary" size="sm" (click)="retry()">
            {{ "chat.composer.useSystemDefaultMicrophoneForCall" | t }}
          </cds-button>
        }
      </app-inline-alert>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatVoiceStatus {
  readonly status = input<RealtimeTalkStatus>();
  readonly detail = input<string | null>();
  /** By default a warning for a microphone that cannot be used, and otherwise an error. */
  readonly tone = input<"danger" | "warning">();
  readonly dismissible = input(false, { transform: flag });
  /** Offered after the chosen microphone failed. */
  readonly useSystemDefaultMicrophone = input<() => Promise<void>>();
  readonly dismissError = output();

  protected readonly pending = computed(
    () => this.status() === "connecting" || (this.status() === "idle" && Boolean(this.detail())),
  );
  protected readonly label = computed(() => voiceStatusLabel(this.status(), this.detail()));
  protected readonly shownTone = computed(
    () =>
      this.tone() ??
      (isRealtimeTalkMicrophoneIssueMessage(this.detail() ?? "") ? "warning" : "danger"),
  );
}
