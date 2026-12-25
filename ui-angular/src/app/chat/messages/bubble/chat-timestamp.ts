import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { formatCompactTokenCount, formatTimeAgo } from "@ui/lib/format.ts";
import { formatCost, formatCostLowerBound, formatNumber } from "@ui/lib/reactive/format.ts";
import { getLocale, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { readVisibleTime } from "@ui/lib/reactive/visible-clock.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { injectPresented } from "../../tools/cards/presented";
import type { MessageGroupMeta } from "../../transcript/engine/message-meta-model";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

const RELATIVE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const RELATIVE_FUTURE_SKEW_MS = 2 * 60 * 1000;
const FORMATS = {
  calendar: {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  },
  day: { month: "short", day: "numeric" },
  year: { month: "short", day: "numeric", year: "numeric" },
  context: {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/** Made again each minute, because the time zone of the computer can change. */
const formatters = new Map<keyof typeof FORMATS, Intl.DateTimeFormat>();
let formattersMinute: number | undefined;
let formattersLocale: string | undefined;

function formatTimestamp(date: Date, format: keyof typeof FORMATS, now = Date.now()): string {
  const minute = Math.floor(now / 60_000);
  const locale = getLocale();
  if (formattersMinute !== minute || formattersLocale !== locale) {
    formatters.clear();
    formattersMinute = minute;
    formattersLocale = locale;
  }
  let formatter = formatters.get(format);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, FORMATS[format]);
    formatters.set(format, formatter);
  }
  return formatter.format(date);
}

function relativeLabel(timestamp: number, calendar: { dateTime: string; label: string }): string {
  if (!calendar.dateTime) {
    return calendar.label;
  }
  const now = Date.now();
  const age = now - timestamp;
  if (age >= -RELATIVE_FUTURE_SKEW_MS && age < RELATIVE_MAX_AGE_MS) {
    const label = formatTimeAgo(Math.max(0, age));
    return label.charAt(0).toLocaleUpperCase(getLocale()) + label.slice(1);
  }
  const date = new Date(timestamp);
  return formatTimestamp(
    date,
    date.getFullYear() === new Date(now).getFullYear() ? "day" : "year",
    now,
  );
}

/**
 * When something was written. With `metadata` it is a button whose tooltip, by click or touch too,
 * holds the exact time and that template.
 */
@Component({
  selector: "app-chat-timestamp",
  imports: [NgTemplateOutlet, Tooltip],
  template: `
    @if (metadata(); as details) {
      <button
        type="button"
        class="msg-meta__summary"
        [appTooltip]="rich"
        [appTooltipOptions]="{ openOnClick: true }"
        [attr.aria-label]="contextLabel()"
      >
        <time class="chat-group-timestamp" aria-live="off" [attr.datetime]="calendar().dateTime">{{
          label()
        }}</time>
      </button>
      <ng-template #rich>
        <span class="msg-meta__details">
          <span class="msg-meta__time">{{ calendar().label }}</span>
          <ng-container [ngTemplateOutlet]="details" />
        </span>
      </ng-template>
    } @else {
      <time
        class="chat-group-timestamp"
        aria-live="off"
        [appTooltip]="calendar().label"
        [attr.datetime]="calendar().dateTime"
        >{{ label() }}</time
      >
    }
  `,
  styleUrl: "./styles/meta.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "msg-meta" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatTimestamp {
  readonly timestamp = input.required<number>();
  readonly metadata = input<TemplateRef<unknown>>();

  private readonly presented = injectPresented();
  protected readonly calendar = computed(() => {
    const date = new Date(this.timestamp());
    return Number.isFinite(date.getTime())
      ? { dateTime: date.toISOString(), label: formatTimestamp(date, "calendar") }
      : { dateTime: "", label: t("chat.messages.unknownDate") };
  });
  protected readonly label = computed(() => {
    if (this.presented()) {
      readVisibleTime(60_000);
    }
    return relativeLabel(this.timestamp(), this.calendar());
  });
  protected readonly contextLabel = computed(() => {
    const { dateTime, label } = this.calendar();
    return t("chat.messages.contextFor", {
      timestamp: dateTime ? formatTimestamp(new Date(dateTime), "context") : label,
    });
  });
}

const TOKEN_FIELDS = [
  ["input", "↑", "msg-meta__tokens"],
  ["output", "↓", "msg-meta__tokens"],
  ["generationTokensPerSecond", "", "msg-meta__rate"],
  ["cacheRead", "R", "msg-meta__cache"],
  ["cacheWrite", "W", "msg-meta__cache"],
] as const;

/** The time of a group, with model, tokens, cost, context and duration behind it. */
@Component({
  selector: "app-message-meta",
  imports: [ChatTimestamp, TranslatePipe],
  template: `
    <app-chat-timestamp [timestamp]="timestamp()" [metadata]="hasDetails() ? details : undefined" />
    <ng-template #details>
      @if (duration(); as duration) {
        <span class="msg-meta__duration">{{ "chat.messages.turnDuration" | t: { duration } }}</span>
      }
      @if (meta(); as meta) {
        @if (meta.usageUnavailable) {
          <span class="msg-meta__tokens">{{ "chat.messages.usageUnavailable" | t }}</span>
        }
        @for (field of tokens(); track field.name) {
          <span [class]="field.class">{{ field.text }}</span>
        }
        @if (meta.cost > 0) {
          <span class="msg-meta__cost">{{ cost() }}</span>
        }
        @if (meta.contextPercent !== null) {
          <span
            class="msg-meta__ctx"
            [class.msg-meta__ctx--danger]="meta.contextPercent >= 90"
            [class.msg-meta__ctx--warn]="meta.contextPercent >= 75 && meta.contextPercent < 90"
            >{{ meta.contextPercent }}% ctx</span
          >
        }
        @if (meta.model) {
          <span class="msg-meta__model">{{ modelName() }}</span>
        }
      }
    </ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageMeta {
  readonly timestamp = input.required<number>();
  readonly meta = input<MessageGroupMeta | null>(null);
  readonly durationMs = input<number>();

  protected readonly duration = computed(() => formatDurationCompact(this.durationMs()));
  protected readonly tokens = computed(() =>
    TOKEN_FIELDS.flatMap(([name, sign, className]) => {
      const value = this.meta()?.[name];
      if (!value) {
        return [];
      }
      const text =
        name === "generationTokensPerSecond"
          ? t("chat.messages.generationRate", {
              rate: formatNumber(value, { maximumSignificantDigits: 3 }),
            })
          : sign + formatCompactTokenCount(value);
      return [{ name, class: className, text }];
    }),
  );
  protected readonly cost = computed(() => {
    const meta = this.meta();
    return meta?.costPartial ? `≥ ${formatCostLowerBound(meta.cost)}` : formatCost(meta?.cost ?? 0);
  });
  protected readonly modelName = computed(() => this.meta()?.model?.split("/").pop());
  protected readonly hasDetails = computed(() => {
    const meta = this.meta();
    return Boolean(
      this.duration() ||
      (meta &&
        (meta.usageUnavailable ||
          this.tokens().length > 0 ||
          meta.cost > 0 ||
          meta.contextPercent !== null ||
          meta.model)),
    );
  });
}
