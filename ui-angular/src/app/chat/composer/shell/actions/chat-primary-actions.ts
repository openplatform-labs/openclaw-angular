import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { Tooltip } from "../../../../shared/floating/tooltip.directive";
import { Kbd } from "../../../../shared/ui/kbd";
import { DictationSendButton, TalkStartButton } from "../../../voice/controls";
import type { RunActions } from "./run-actions";
import { ChatAbortAction, SendButton } from "./send-button";

/** The name of the button says it already. */
const TOOLTIP = { describe: false };

/**
 * The buttons at the end of the composer: send, steer, queue or suggest, and in their place stop,
 * Talk, or the one that sends what is being dictated. The buttons of the microphone and of a running
 * Talk stand before them and are `app-composer-voice-controls`.
 *
 *     <app-chat-primary-actions [actions]="actions" />
 *
 * Port of ChatPrimaryActions in ui/src/pages/chat/components/chat-composer-controls.tsx.
 */
@Component({
  selector: "app-chat-primary-actions",
  imports: [ChatAbortAction, DictationSendButton, Kbd, SendButton, TalkStartButton, Tooltip],
  template: `
    @if (actions().stopBeside()) {
      <app-chat-abort-action [stop]="actions().stop()" />
    }
    <span class="chat-mobile-primary-action chat-desktop-primary-action">
      @switch (primary()) {
        @case ("stop") {
          <app-chat-abort-action [stop]="actions().stop()" />
        }
        @case ("dictation-send") {
          <app-dictation-send-button
            [dictation]="actions().dictation()!"
            [send]="actions().submit"
          />
        }
        @case ("talk") {
          <app-talk-start-button (start)="actions().startTalk()" />
        }
        @case ("send") {
          @let send = actions().send();
          <!-- Around the button, because one that is disabled does not notice the mouse. -->
          <span
            class="chat-send-btn-tooltip"
            [appTooltip]="send.tooltip.text ?? shortcut"
            [appTooltipOptions]="tooltip"
          >
            <button
              appSendButton
              [label]="send.label"
              [name]="send.name"
              [waiting]="send.waiting"
              [sending]="send.sending"
              [busy]="send.busy"
              [disabled]="send.disabled"
              (click)="actions().submit($event)"
            ></button>
          </span>
        }
      }
    </span>
    <ng-template #shortcut>
      @if (hint(); as hint) {
        {{ hint.label }}
        <kbd [appKbd]="hint.combo"></kbd>
        @if (hint.alternate; as alternate) {
          · {{ alternate.label }}
          <kbd [appKbd]="alternate.keys"></kbd>
        }
      }
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPrimaryActions {
  readonly actions = input.required<RunActions>();
  protected readonly tooltip = TOOLTIP;
  protected readonly primary = computed(() => {
    const primary = this.actions().primary();
    return primary === "dictation-send" && !this.actions().dictation() ? "send" : primary;
  });
  protected readonly hint = computed(() => {
    const { tooltip } = this.actions().send();
    return tooltip.text === undefined ? tooltip : undefined;
  });
}
