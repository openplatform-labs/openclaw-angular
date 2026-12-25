import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSystemNoticeEnglish } from "@ui/i18n/locales/en-chat-system-notice.ts";
import { takeGraphemes } from "@ui/lib/graphemes.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerChatSystemNoticeEnglish);

const MAX_TITLE_GRAPHEMES = 80;

/** The title of a failed run. While it waits for its retry, the content of the tag is the title. */
@Component({
  selector: "app-chat-run-failure-heading",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div class="chat-run-failure__heading">
      <svg class="chat-run-failure__icon" [appIcon]="waiting() ? clock : failed"></svg>
      <bdi class="chat-run-failure__title">
        @if (waiting()) {
          <ng-content />
        } @else if (overlong()) {
          {{ "chat.recovery.failedTitle" | t }}
        } @else {
          {{ title() }}
        }
      </bdi>
      @if (repeated(); as count) {
        <span class="chat-run-failure__repeat"
          >· {{ "chat.recovery.failedRepeatCount" | t: { count } }}</span
        >
      }
    </div>
    @if (overlong(); as text) {
      <p class="chat-run-failure__description" dir="auto">{{ text }}</p>
    }
  `,
  styleUrl: "./styles/run-failure.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatRunFailureHeading {
  readonly title = input.required<string | undefined>();
  readonly repeatCount = input<number>();
  readonly waiting = input(false, { transform: flag });

  protected readonly clock = iconFor("clock");
  protected readonly failed = iconFor("circleX");
  protected readonly overlong = computed(() => {
    const title = this.title();
    return title && takeGraphemes(title, MAX_TITLE_GRAPHEMES) !== title ? title : undefined;
  });
  protected readonly repeated = computed(() => {
    const count = this.repeatCount() ?? 1;
    return count > 1 ? String(count) : undefined;
  });
}
