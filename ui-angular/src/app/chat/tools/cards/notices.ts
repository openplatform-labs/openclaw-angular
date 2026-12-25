import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import type { AgentActivityItem } from "@openclaw/gateway-protocol";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { ChatCompaction } from "@ui/lib/chat/chat-types.ts";
import { formatCompactTokenCount, formatTimeMs } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { useToolCardStyles } from "./tool-card-styles";

registerEnglishCatalog(registerChatToolLabelsEnglish);

/** A change that the run made by itself, such as leaving the fast mode. */
@Component({
  selector: "app-chat-status-note",
  imports: [IconDirective],
  template: `
    <div class="chat-tool-msg-summary chat-tool-row chat-status-note" role="status">
      <span class="chat-tool-msg-summary__icon"><svg [appIcon]="zap"></svg></span>
      <span class="chat-tool-row__title">{{ label() }}</span>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatStatusNote {
  readonly item = input.required<AgentActivityItem>();
  protected readonly zap = iconFor("zap");
  protected readonly label = computed(() => {
    const { itemId, title } = this.item();
    return itemId === "fast-mode-auto:off"
      ? t("chat.toolCards.statusNote.fastModeOff")
      : itemId === "fast-mode-auto:on"
        ? t("chat.toolCards.statusNote.fastModeOn")
        : title;
  });

  constructor() {
    useToolCardStyles();
  }
}

export function formatCompactionSavings(before?: number, after?: number): string | undefined {
  if (
    before == null ||
    after == null ||
    !Number.isFinite(before) ||
    !Number.isFinite(after) ||
    after < 0 ||
    before <= after
  ) {
    return undefined;
  }
  const saved = before - after;
  return t("chat.compaction.savedTokensWithPercent", {
    count: formatCompactTokenCount(Math.floor(saved)),
    percent: String(Math.round((saved / before) * 1000) / 10),
  });
}

/** The row for a summary of older messages, with what it saved. */
@Component({
  selector: "app-chat-compaction-activity",
  imports: [IconDirective, TranslatePipe],
  template: `
    <details
      #details
      class="chat-tool-msg-collapse chat-compaction-activity"
      [attr.data-chat-row-key]="item().key"
      [attr.data-ts]="item().timestamp"
      (toggle)="open.set(details.open)"
    >
      <summary class="chat-inline-disclosure chat-tool-msg-summary chat-tool-row">
        <span class="chat-tool-msg-summary__icon"><svg [appIcon]="layers"></svg></span>
        <span
          class="chat-tool-row__title"
          role="status"
          [class.text-shimmer]="item().phase === 'active'"
          >{{ item().label }}</span
        >
        <span class="chat-tool-row__chevron" aria-hidden="true"
          ><svg [appIcon]="chevron"></svg
        ></span>
      </summary>
      @if (open()) {
        <div class="chat-tool-msg-body muted">
          <div class="chat-tool-kv">
            @if (savings(); as savings) {
              <div>{{ savings }}</div>
            }
            @if (duration(); as duration) {
              <div>{{ "chat.compaction.duration" | t: { duration } }}</div>
            }
            <div>{{ time() }}</div>
          </div>
        </div>
      }
    </details>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCompactionActivity {
  readonly item = input.required<ChatCompaction>();

  protected readonly open = signal(false);
  protected readonly layers = iconFor("layers");
  protected readonly chevron = iconFor("chevronRight");
  protected readonly savings = computed(() =>
    formatCompactionSavings(this.item().tokensBefore, this.item().tokensAfter),
  );
  protected readonly duration = computed(() => {
    const { durationMs } = this.item();
    return durationMs == null ? undefined : `${(durationMs / 1000).toFixed(1)}s`;
  });
  protected readonly time = computed(() => formatTimeMs(this.item().timestamp));

  constructor() {
    useToolCardStyles();
  }
}
