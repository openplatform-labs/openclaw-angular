import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { fallbackSpeedLabel } from "@ui/pages/chat/chat-fallback-speed.ts";
import type { FallbackStatus } from "@ui/pages/chat/tool-stream-contract.ts";
import { createTimeout } from "../../../../core/adapters/timers";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../../shared/ui/icons";

registerEnglishCatalog(registerChatComposerEnglish);

const SHOWN_MS = 8_000;

/**
 * Says for a moment that the chosen model answers again, after another one took its place.
 *
 * Port of ui/src/pages/chat/components/chat-composer-status.tsx.
 */
@Component({
  selector: "app-composer-fallback-indicator",
  imports: [IconDirective, Tooltip],
  template: `
    @if (notice(); as notice) {
      <div
        class="compaction-indicator compaction-indicator--fallback-cleared"
        role="status"
        aria-live="polite"
        [attr.aria-label]="notice.details"
        [appTooltip]="notice.details"
        [appTooltipOptions]="tooltip"
      >
        <svg [appIcon]="check"></svg>
        {{ notice.text }}
      </div>
    }
  `,
  styleUrl: "./styles/compaction-indicator.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerFallbackIndicator {
  readonly status = input.required<FallbackStatus | null | undefined>();

  protected readonly check = iconFor("check");
  protected readonly tooltip = { describe: false };
  /** The status whose time is over. */
  private readonly past = signal<FallbackStatus | null>(null);

  protected readonly notice = computed(() => {
    const status = this.status();
    if (status?.phase !== "cleared" || status === this.past()) {
      return undefined;
    }
    if (Date.now() - status.occurredAt >= SHOWN_MS) {
      return undefined;
    }
    const { selected, previous, reason, attempts } = status;
    const speed = fallbackSpeedLabel(status.requestedFastMode);
    return {
      text: [t("chat.composer.fallbackCleared", { model: selected }), speed]
        .filter(Boolean)
        .join(" · "),
      details: [
        t("chat.composer.fallbackSelected", { model: selected }),
        t("chat.composer.fallbackCurrent", { model: selected }),
        speed,
        previous ? t("chat.composer.fallbackPrevious", { model: previous }) : null,
        reason ? t("chat.composer.fallbackReason", { reason }) : null,
        attempts.length > 0
          ? t("chat.composer.fallbackAttempts", { attempts: attempts.slice(0, 3).join(" | ") })
          : null,
      ]
        .filter(Boolean)
        .join(speed === undefined ? " • " : " · "),
    };
  });

  constructor() {
    const hide = createTimeout(() => this.past.set(this.status() ?? null));
    effect(() => {
      const status = this.status();
      untracked(() => {
        if (status?.phase === "cleared") {
          hide.schedule(Math.max(0, status.occurredAt + SHOWN_MS - Date.now()));
        } else {
          hide.cancel();
        }
      });
    });
  }
}

/** The class of these small notices, for a text of another part above the composer. */
@Component({
  selector: "app-composer-notice",
  template: `<div class="compaction-indicator" role="status" aria-live="polite" [class]="look()">
    {{ text() }}
  </div>`,
  styleUrl: "./styles/compaction-indicator.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerNotice {
  readonly text = input.required<string>();
  readonly look = input("");
}
