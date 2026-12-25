import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
} from "@angular/core";
import { registerChatSystemNoticeEnglish } from "@ui/i18n/locales/en-chat-system-notice.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";

registerEnglishCatalog(registerChatSystemNoticeEnglish);

/** "Retrying in 12 s", then "Retrying". */
@Component({
  selector: "openclaw-chat-retry-status",
  template: "{{ text() }}",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatRetryStatus {
  readonly retryAt = input.required<number | null | undefined>();

  /** The clock rests when the time is over. */
  readonly #counting = linkedSignal(() => (this.retryAt() ?? 0) > Date.now());
  readonly #now = createVisibleTime(1_000, { active: this.#counting });
  readonly #remaining = computed(() =>
    Math.max(0, Math.ceil(((this.retryAt() ?? 0) - this.#now()) / 1_000)),
  );
  protected readonly text = computed(() => {
    const seconds = this.#remaining();
    return seconds > 0
      ? t("chat.recovery.retryingIn", { seconds: String(seconds) })
      : t("chat.recovery.retrying");
  });

  constructor() {
    effect(() => {
      if (this.#remaining() === 0) {
        this.#counting.set(false);
      }
    });
  }
}
