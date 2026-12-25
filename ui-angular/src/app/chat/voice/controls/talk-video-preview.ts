import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * What the camera sends to the running Talk, above the composer. The user sees themselves as in a
 * mirror, unless the camera looks away from them.
 *
 * Port of the preview in ui/src/pages/chat/components/chat-composer-view.tsx.
 */
@Component({
  selector: "app-talk-video-preview",
  imports: [IconDirective, Tooltip, TranslatePipe],
  template: `
    <video
      autoplay
      playsinline
      [class.agent-chat__video-preview-mirrored]="mirrored()"
      [muted]="true"
      [srcObject]="stream()"
      [attr.aria-label]="'chat.composer.cameraPreview' | t"
    ></video>
    @if (canSwitch()) {
      @let label = "chat.composer.switchCamera" | t;
      <button
        type="button"
        class="agent-chat__video-preview-switch"
        [disabled]="pending()"
        [attr.aria-label]="label"
        [appTooltip]="label"
        [appTooltipOptions]="{ describe: false }"
        (click)="switchCamera.emit()"
      >
        <svg [appIcon]="icon"></svg>
      </button>
    }
  `,
  styleUrl: "./styles/video-preview.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "agent-chat__video-preview" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkVideoPreview {
  readonly stream = input.required<MediaStream>();
  /** There is another camera. */
  readonly canSwitch = input(false, { transform: flag });
  readonly pending = input(false, { transform: flag });
  readonly switchCamera = output();

  protected readonly icon = iconFor("switchCamera");
  protected readonly mirrored = computed(
    () => this.stream().getVideoTracks()[0]?.getSettings().facingMode !== "environment",
  );
}
