import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { RealtimeTalkLevelSignal } from "@ui/pages/chat/talk/level.ts";
import type { RealtimeTalkStatus } from "@ui/pages/chat/talk/session.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { MicrophoneActivity } from "./microphone-activity";

registerEnglishCatalog(registerChatComposerEnglish);

/** The label is the accessible name already. */
const TOOLTIP = { describe: false };

/** Starts a Talk. It stands where the send button is while there is nothing to send. */
@Component({
  selector: "app-talk-start-button",
  imports: [IconDirective, Tooltip, TranslatePipe],
  template: `
    @let label = "chat.composer.realtimeTalkCapability" | t;
    <button
      type="button"
      class="chat-send-btn chat-send-btn--talk-idle"
      aria-pressed="false"
      [attr.aria-label]="label"
      [appTooltip]="label"
      [appTooltipOptions]="tooltip"
      (click)="start.emit()"
    >
      <svg [appIcon]="icon"></svg>
    </button>
  `,
  styleUrl: "./styles/voice-buttons.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkStartButton {
  readonly start = output();
  protected readonly icon = iconFor("audioLines");
  protected readonly tooltip = TOOLTIP;
}

/** Ends the running Talk. It shows the voice of the user, and the stop sign on hover and focus. */
@Component({
  selector: "app-talk-stop-button",
  imports: [IconDirective, MicrophoneActivity, Tooltip, TranslatePipe],
  template: `
    @let label = "chat.composer.stopVoiceInput" | t;
    <button
      #button
      type="button"
      class="chat-send-btn chat-send-btn--voice-live"
      aria-pressed="true"
      [class.chat-send-btn--voice-error]="failed()"
      [attr.aria-label]="label"
      [appTooltip]="label"
      [appTooltipOptions]="tooltip"
      (click)="stop.emit()"
    >
      @if (!failed()) {
        <openclaw-microphone-activity [status]="status()" [inputLevel]="inputLevel()" />
      }
      <span class="chat-send-btn__voice-stop-glyph"><svg [appIcon]="icon"></svg></span>
    </button>
  `,
  styleUrl: "./styles/voice-buttons.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkStopButton {
  readonly status = input<RealtimeTalkStatus>();
  readonly inputLevel = input<RealtimeTalkLevelSignal>();
  readonly stop = output();
  protected readonly icon = iconFor("stop");
  protected readonly tooltip = TOOLTIP;
  protected readonly failed = computed(() => this.status() === "error");
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>("button");

  focus(options?: FocusOptions): void {
    this.button().nativeElement.focus(options);
  }
}

/** Shows the camera to the running Talk, or stops that. */
@Component({
  selector: "app-talk-camera-button",
  imports: [IconDirective, Tooltip, TranslatePipe],
  template: `
    @let label = (enabled() ? "chat.composer.turnCameraOff" : "chat.composer.turnCameraOn") | t;
    <button
      type="button"
      class="chat-send-btn chat-send-btn--voice"
      [disabled]="disabled()"
      [attr.aria-label]="label"
      [attr.aria-pressed]="enabled()"
      [appTooltip]="label"
      [appTooltipOptions]="tooltip"
      (click)="toggle.emit()"
    >
      <svg [appIcon]="enabled() ? icons.off : icons.on"></svg>
    </button>
  `,
  styleUrl: "./styles/voice-buttons.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkCameraButton {
  readonly enabled = input.required({ transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly toggle = output();
  protected readonly icons = { on: iconFor("camera"), off: iconFor("cameraOff") };
  protected readonly tooltip = TOOLTIP;
}
