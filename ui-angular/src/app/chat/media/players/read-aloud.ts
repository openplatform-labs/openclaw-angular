import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { ReadAloudFailure } from "./read-aloud-failure";
import { ReadAloudPlayback } from "./read-aloud-playback";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

/**
 * Reads a reply aloud. Hidden while text-to-speech is not configured or not allowed.
 *
 * Port of ui/src/pages/chat/components/chat-read-aloud.tsx.
 */
@Component({
  selector: "app-read-aloud",
  imports: [IconDirective, ReadAloudFailure, Tooltip],
  template: `
    @if (playback.playing() || playback.available()) {
      <button
        #button
        type="button"
        class="chat-footer-btn chat-read-aloud-btn"
        [appTooltip]="label()"
        [appTooltipOptions]="{ describe: false }"
        [attr.aria-label]="label()"
        [attr.aria-pressed]="playback.playing()"
        (click)="playback.toggle()"
      >
        <svg [appIcon]="playback.playing() ? icons.square : icons.volume2"></svg>
      </button>
      @if (!playback.playing() && playback.failure(); as failure) {
        <app-read-aloud-failure [error]="failure.error" [sessionKey]="sessionKey()" />
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadAloud {
  readonly text = input.required<string>();
  readonly sessionKey = input<string>();
  /** Receives the button each time it appears. */
  readonly buttonRef = input<(element: HTMLButtonElement) => void>();

  protected readonly icons = iconData;
  protected readonly playback = new ReadAloudPlayback(() => this.text(), this.sessionKey);
  protected readonly label = computed(() =>
    t(this.playback.playing() ? "chat.messages.stopReading" : "chat.messages.readAloud"),
  );
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>("button");

  constructor() {
    effect(() => {
      const button = this.button()?.nativeElement;
      const buttonRef = this.buttonRef();
      if (button) {
        untracked(() => buttonRef?.(button));
      }
    });
    inject(DestroyRef).onDestroy(() => this.playback.stop());
  }
}
