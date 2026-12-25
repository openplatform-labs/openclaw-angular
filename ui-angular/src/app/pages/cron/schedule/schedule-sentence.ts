import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  ALL_DAYS,
  type CronSentence,
  formatCronSentence,
  parseCronSentence,
  scheduleKindPatch,
  type SentenceFrequency,
  sentenceForFrequency,
} from "@ui/pages/cron/schedule-sentence.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import type { CronProps } from "../cron-props";
import { CronChoice, CronPartBody, CronSentencePart } from "./sentence-part";
import { daysLabel, timeLabel, weekdayName } from "./sentence-text";

export type FrequencyPreference = "custom" | "daily" | null;

const FREQUENCIES = [
  "daily",
  "hourly",
  "weekly",
  "monthly",
  "every",
  "once",
  "custom",
] as const satisfies readonly SentenceFrequency[];

const pad = (value: number) => String(value).padStart(2, "0");
const choices = (min: number, max: number, text: (value: number) => string) =>
  Array.from({ length: Math.max(0, max - min + 1) }, (_, index) => ({
    value: String(min + index),
    label: text(min + index),
  }));

/**
 * When an automation runs, as a sentence: "Daily on weekdays at 9:00 AM". Each part changes the cron
 * expression of the form. An expression that no sentence can say is `custom`, and is not touched.
 */
@Component({
  selector: "app-cron-schedule-sentence",
  imports: [CronChoice, CronPartBody, CronSentencePart, SettingsSelect, TranslatePipe],
  template: `
    <app-cron-sentence-part
      testId="cron-schedule-frequency"
      [label]="'cron.form.repeat' | t"
      [text]="frequencyLabel()"
    >
      <ng-template appCronPartBody let-close>
        <div class="cron-sentence__choices" role="group" [attr.aria-label]="'cron.form.repeat' | t">
          @for (option of frequencies; track option) {
            <app-cron-choice
              [selected]="frequency() === option"
              [label]="'cron.schedule.' + option | t"
              [testId]="'cron-schedule-frequency-' + option"
              (choose)="chooseFrequency(option); close()"
            />
          }
          @if (canChooseEvent()) {
            <app-cron-choice
              testId="cron-schedule-frequency-event"
              [selected]="props().form.scheduleKind === 'event'"
              [label]="'cron.events.label' | t"
              (choose)="chooseEvent(); close()"
            />
          }
          @if (keepsKind()) {
            <app-cron-choice selected [label]="frequencyLabel()" (choose)="close()" />
          }
        </div>
      </ng-template>
    </app-cron-sentence-part>

    @if (days(); as current) {
      <app-cron-sentence-part
        testId="cron-schedule-days"
        [label]="'cron.schedule.days' | t"
        [rowLabel]="'cron.schedule.on' | t"
        [text]="onDays(daysLabel(current.days))"
      >
        <ng-template appCronPartBody>
          <div
            class="cron-sentence__days"
            role="group"
            [attr.aria-label]="'cron.schedule.days' | t"
          >
            @for (day of allDays; track day) {
              <button
                type="button"
                class="cron-sentence__day"
                [attr.aria-pressed]="current.days.includes(day)"
                [attr.aria-label]="weekdayName(day, 'long')"
                [attr.data-test-id]="'cron-schedule-day-' + day"
                (click)="toggleDay(day)"
              >
                {{ weekdayName(day, "narrow") }}
              </button>
            }
          </div>
        </ng-template>
      </app-cron-sentence-part>
    }

    @if (weekly(); as current) {
      <app-cron-sentence-part
        testId="cron-schedule-day"
        [label]="'cron.schedule.day' | t"
        [rowLabel]="'cron.schedule.on' | t"
        [text]="onDays(weekdayName(current.day, 'long'))"
      >
        <ng-template appCronPartBody let-close>
          <div
            class="cron-sentence__choices"
            role="group"
            [attr.aria-label]="'cron.schedule.day' | t"
          >
            @for (day of weekdaysFromMonday; track day) {
              <app-cron-choice
                [selected]="current.day === day"
                [label]="weekdayName(day, 'long')"
                [testId]="'cron-schedule-weekday-' + day"
                (choose)="write({ ...current, day }); close()"
              />
            }
          </div>
        </ng-template>
      </app-cron-sentence-part>
    }

    @if (monthly(); as current) {
      <app-cron-sentence-part
        testId="cron-schedule-date"
        [label]="'cron.schedule.dayOfMonth' | t"
        [rowLabel]="'cron.schedule.onThe' | t"
        [text]="
          phoneLayout()
            ? '' + current.dayOfMonth
            : ('cron.schedule.onDayOfMonth' | t: { day: '' + current.dayOfMonth })
        "
      >
        <ng-template appCronPartBody>
          <div class="cron-sentence__field">
            <span aria-hidden="true">{{ "cron.schedule.dayOfMonth" | t }}</span>
            <app-settings-select
              data-test-id="cron-schedule-date-input"
              [label]="'cron.schedule.dayOfMonth' | t"
              [options]="datesOfMonth"
              [value]="'' + current.dayOfMonth"
              (valueChange)="write({ ...current, dayOfMonth: +$event })"
            />
          </div>
        </ng-template>
      </app-cron-sentence-part>
    }

    @if (hourly(); as current) {
      <app-cron-sentence-part
        testId="cron-schedule-hours"
        [label]="'cron.schedule.hours' | t"
        [rowLabel]="(current.hours ? 'cron.schedule.betweenLabel' : 'cron.schedule.hours') | t"
        [text]="hoursText()"
      >
        <ng-template appCronPartBody let-close>
          <div
            class="cron-sentence__choices"
            role="group"
            [attr.aria-label]="'cron.schedule.hours' | t"
          >
            <app-cron-choice
              testId="cron-schedule-all-day"
              [selected]="!current.hours"
              [label]="'cron.schedule.allDayOption' | t"
              (choose)="write({ ...current, hours: null }); close()"
            />
            <app-cron-choice
              testId="cron-schedule-between"
              [selected]="!!current.hours"
              [label]="'cron.schedule.betweenOption' | t"
              (choose)="write({ ...current, hours: current.hours ?? { from: 9, until: 17 } })"
            />
          </div>
          @if (current.hours; as hours) {
            <div class="cron-sentence__range">
              <div class="cron-sentence__field">
                <span aria-hidden="true">{{ "cron.schedule.from" | t }}</span>
                <app-settings-select
                  data-test-id="cron-schedule-from"
                  [label]="'cron.schedule.from' | t"
                  [options]="fromOptions()"
                  [value]="'' + hours.from"
                  (valueChange)="write({ ...current, hours: { ...hours, from: +$event } })"
                />
              </div>
              <div class="cron-sentence__field">
                <span aria-hidden="true">{{ "cron.schedule.until" | t }}</span>
                <app-settings-select
                  data-test-id="cron-schedule-until"
                  [label]="'cron.schedule.until' | t"
                  [options]="untilOptions()"
                  [value]="'' + hours.until"
                  (valueChange)="write({ ...current, hours: { ...hours, until: +$event } })"
                />
              </div>
            </div>
          }
        </ng-template>
      </app-cron-sentence-part>
    }

    @if (timed(); as current) {
      <app-cron-sentence-part
        testId="cron-schedule-time"
        [label]="'cron.schedule.time' | t"
        [rowLabel]="'cron.form.at' | t"
        [text]="
          phoneLayout()
            ? timeLabel(current.hour, current.minute)
            : ('cron.schedule.atTime' | t: { time: timeLabel(current.hour, current.minute) })
        "
      >
        <ng-template appCronPartBody>
          <label class="cron-sentence__field">
            <span>{{ "cron.schedule.time" | t }}</span>
            <input
              #time
              type="time"
              class="settings-input"
              step="60"
              data-test-id="cron-schedule-time-input"
              [value]="clock(current)"
              (change)="writeTime(current, time)"
            />
          </label>
        </ng-template>
      </app-cron-sentence-part>
    }
  `,
  host: {
    class: "cron-sentence",
    role: "group",
    "[attr.aria-label]": "repeatLabel()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronScheduleSentence {
  readonly props = input.required<Pick<CronProps, "form" | "onFormChange">>();
  readonly frequency = input.required<SentenceFrequency | null>();
  /** Each part is a row, so its text needs no "on" and "at". */
  readonly phoneLayout = input(false, { transform: flag });
  readonly canChooseEvent = input(false, { transform: flag });
  /** What the person chose, where the expression alone would read as another frequency. */
  readonly frequencyPreference = output<FrequencyPreference>();

  protected readonly frequencies = FREQUENCIES;
  protected readonly allDays = ALL_DAYS;
  protected readonly weekdaysFromMonday = [1, 2, 3, 4, 5, 6, 0] as const;
  protected readonly datesOfMonth = choices(1, 31, String);
  protected readonly daysLabel = daysLabel;
  protected readonly timeLabel = timeLabel;
  protected readonly weekdayName = weekdayName;
  protected readonly repeatLabel = computed(() => t("cron.form.repeat"));

  /** Changes at once, so that a second quick choice builds on the first. */
  private readonly expression = linkedSignal(() => this.props().form.cronExpr);
  private readonly sentence = computed((): CronSentence | null => {
    const { form } = this.props();
    const frequency = this.frequency();
    if (form.scheduleKind !== "cron" || frequency === "custom") return null;
    const parsed = parseCronSentence(this.expression());
    return frequency === "daily" && parsed?.frequency === "weekly"
      ? { frequency: "daily", days: [parsed.day], hour: parsed.hour, minute: parsed.minute }
      : parsed;
  });
  protected readonly days = computed(() => {
    const sentence = this.sentence();
    return sentence?.frequency === "hourly" || sentence?.frequency === "daily" ? sentence : null;
  });
  protected readonly hourly = computed(() => {
    const sentence = this.sentence();
    return sentence?.frequency === "hourly" ? sentence : null;
  });
  protected readonly weekly = computed(() => {
    const sentence = this.sentence();
    return sentence?.frequency === "weekly" ? sentence : null;
  });
  protected readonly monthly = computed(() => {
    const sentence = this.sentence();
    return sentence?.frequency === "monthly" ? sentence : null;
  });
  protected readonly timed = computed(() => {
    const sentence = this.sentence();
    return sentence && sentence.frequency !== "hourly" ? sentence : null;
  });

  protected readonly keepsKind = computed(() => {
    const kind = this.props().form.scheduleKind;
    return kind === "on-exit" || kind === "stream";
  });
  protected readonly frequencyLabel = computed(() => {
    const frequency = this.frequency();
    if (frequency) return t(`cron.schedule.${frequency}`);
    const kind = this.props().form.scheduleKind;
    if (kind === "on-exit") return t("cron.form.repeatOnExit");
    return t(kind === "stream" ? "cron.form.repeatStream" : "cron.events.label");
  });
  protected readonly hoursText = computed(() => {
    const hours = this.hourly()?.hours;
    if (!hours) return t("cron.schedule.allDay");
    const from = timeLabel(hours.from);
    const until = timeLabel(hours.until);
    return this.phoneLayout() ? `${from} – ${until}` : t("cron.schedule.between", { from, until });
  });
  protected readonly fromOptions = computed(() =>
    choices(0, (this.hourly()?.hours?.until ?? 24) - 1, timeLabel),
  );
  protected readonly untilOptions = computed(() =>
    choices((this.hourly()?.hours?.from ?? -1) + 1, 23, timeLabel),
  );

  protected onDays(days: string): string {
    return this.phoneLayout() ? days : t("cron.schedule.onDays", { days });
  }

  protected clock({ hour, minute }: { hour: number; minute: number }): string {
    return `${pad(hour)}:${pad(minute)}`;
  }

  protected write(sentence: CronSentence): void {
    const cronExpr = formatCronSentence(sentence);
    this.expression.set(cronExpr);
    this.props().onFormChange({ cronExpr });
  }

  protected writeTime(
    sentence: Exclude<CronSentence, { frequency: "hourly" }>,
    field: HTMLInputElement,
  ): void {
    const match = /^(\d{2}):(\d{2})$/u.exec(field.value);
    if (match) {
      this.write({ ...sentence, hour: Number(match[1]), minute: Number(match[2]) });
    } else {
      field.value = this.clock(sentence);
    }
  }

  protected toggleDay(day: number): void {
    const sentence = this.days();
    if (!sentence) return;
    const days = sentence.days.includes(day)
      ? sentence.days.filter((value) => value !== day)
      : [...sentence.days, day];
    if (days.length === 0) return;
    if (sentence.frequency === "daily") this.frequencyPreference.emit("daily");
    this.write({ ...sentence, days });
  }

  protected chooseFrequency(frequency: SentenceFrequency): void {
    this.frequencyPreference.emit(
      frequency === "custom" || frequency === "daily" ? frequency : null,
    );
    const { form, onFormChange } = this.props();
    const isCron = form.scheduleKind === "cron";
    if (frequency === "once") {
      onFormChange(scheduleKindPatch(form, "at"));
    } else if (frequency === "every") {
      onFormChange(scheduleKindPatch(form, "every"));
    } else if (frequency === "custom") {
      if (!isCron) onFormChange(scheduleKindPatch(form, "cron"));
    } else {
      const current = isCron ? parseCronSentence(form.cronExpr) : null;
      onFormChange({
        ...(isCron ? {} : scheduleKindPatch(form, "cron")),
        cronExpr: formatCronSentence(sentenceForFrequency(frequency, current)),
      });
    }
  }

  protected chooseEvent(): void {
    const { form, onFormChange } = this.props();
    if (form.scheduleKind === "event") return;
    this.frequencyPreference.emit(null);
    onFormChange(scheduleKindPatch(form, "event"));
  }
}
