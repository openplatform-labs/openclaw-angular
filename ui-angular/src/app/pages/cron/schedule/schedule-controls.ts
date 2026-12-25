import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import earth from "@carbon/icons/es/earth/16.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { formSentenceFrequency, type SentenceFrequency } from "@ui/pages/cron/schedule-sentence.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { CronFieldKey, CronProps } from "../cron-props";
import { CronSelect, CronTrayInput } from "../form/cron-fields";
import { errorIdForField } from "../form/form-fields";
import { CronScheduleSentence, type FrequencyPreference } from "./schedule-sentence";

/** The fields of CronScheduleControls that can have an error. */
export const TRAY_SCHEDULE_FIELDS = ["scheduleAt", "everyAmount", "cronExpr"] as const;

export const INTERVAL_UNITS = ["seconds", "minutes", "hours", "days"] as const;

/** The line below the prompt that says when the automation runs. */
@Component({
  selector: "app-cron-schedule-controls",
  imports: [CronScheduleSentence, CronSelect, CronTrayInput, IconDirective, TranslatePipe],
  template: `
    <app-cron-schedule-sentence
      [props]="props()"
      [frequency]="frequency()"
      [canChooseEvent]="canChooseEvent()"
      [phoneLayout]="phoneLayout()"
      (frequencyPreference)="prefer($event)"
    />
    @switch (props().form.scheduleKind) {
      @case ("at") {
        <span class="cron-sentence__row">
          <span class="cron-sentence__label" aria-hidden="true">{{ "cron.form.at" | t }}</span>
          <app-cron-tray-input
            field="scheduleAt"
            errorKey="scheduleAt"
            type="datetime-local"
            required
            [props]="props()"
            [label]="
              (props().editingJob?.schedule?.kind === 'at'
                ? 'cron.form.configuredTime'
                : 'cron.form.runAt'
              ) | t
            "
          />
        </span>
      }
      @case ("every") {
        <span class="cron-sentence__row">
          <span class="cron-sentence__label" aria-hidden="true">{{ "cron.form.every" | t }}</span>
          <span class="cron-tray-pair">
            <app-cron-tray-input
              field="everyAmount"
              errorKey="everyAmount"
              required
              [props]="props()"
              [label]="'cron.form.every' | t"
              [placeholder]="'cron.form.everyAmountPlaceholder' | t"
            />
            <span class="cron-tray-picker">
              <app-cron-select
                field="everyUnit"
                inline
                [props]="props()"
                [label]="'cron.form.unit' | t"
                [options]="units()"
              />
            </span>
          </span>
        </span>
      }
      @case ("cron") {
        @if (frequency() === "custom") {
          <span class="cron-sentence__row">
            <span class="cron-sentence__label" aria-hidden="true">{{
              "cron.form.expression" | t
            }}</span>
            <app-cron-tray-input
              field="cronExpr"
              errorKey="cronExpr"
              required
              mono
              [props]="expressionProps()"
              [label]="'cron.form.expression' | t"
              [placeholder]="'cron.form.expressionPlaceholder' | t"
            />
          </span>
        }
        @if (timeZone(); as timeZone) {
          <span class="cron-sentence__row">
            <span class="cron-sentence__label" aria-hidden="true">{{
              "cron.form.timezoneOptional" | t
            }}</span>
            <span
              class="cron-tray-note__text"
              data-test-id="cron-schedule-note"
              [title]="'cron.form.timezoneOptional' | t"
              ><svg [appIcon]="earth"></svg
              ><span class="sr-only">{{ "cron.form.timezoneOptional" | t }}: </span
              ><span>{{ timeZone }}</span></span
            >
          </span>
        }
      }
    }
  `,
  styleUrl: "./tray.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "cron-editor-schedule" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronScheduleControls {
  readonly props = input.required<CronProps>();
  readonly phoneLayout = input(false, { transform: flag });

  protected readonly earth = earth;
  /** Applies to the job it was chosen for, and only while the schedule is a cron expression. */
  private readonly preference = signal<{
    readonly jobId: string | undefined;
    readonly mode: "custom" | "daily";
  } | null>(null);

  protected readonly frequency = computed((): SentenceFrequency | null => {
    const { editingJob, form } = this.props();
    const preference = this.preference();
    const preferred =
      form.scheduleKind === "cron" && preference?.jobId === editingJob?.id
        ? preference?.mode
        : undefined;
    if (preferred === "custom") return "custom";
    const read = formSentenceFrequency(form);
    return preferred === "daily" && read === "weekly" ? "daily" : read;
  });
  protected readonly canChooseEvent = computed(() => {
    const { eventSource, form, status } = this.props();
    return (
      form.scheduleKind === "event" ||
      (Boolean(eventSource?.available) && status?.triggersEnabled !== false)
    );
  });
  protected readonly units = computed(() =>
    INTERVAL_UNITS.map((value) => ({ value, label: t(`cron.form.${value}`) })),
  );
  protected readonly timeZone = computed(() => this.props().form.cronTz.trim());
  /** While somebody types an expression, it stays a text, whatever it could be read as. */
  protected readonly expressionProps = computed(() => {
    const props = this.props();
    return {
      ...props,
      onFormChange: (patch: Parameters<CronProps["onFormChange"]>[0]) => {
        this.prefer("custom");
        props.onFormChange(patch);
      },
    };
  });

  protected prefer(mode: FrequencyPreference): void {
    this.preference.set(mode && { jobId: this.props().editingJob?.id, mode });
  }
}

/** The errors of the small fields, which have no room for them. */
@Component({
  selector: "app-cron-tray-errors",
  imports: [TranslatePipe],
  template: `
    @for (error of errors(); track error.field) {
      <div class="cron-help cron-error" role="alert" [id]="errorIdForField(error.field)">
        {{ error.message | t }}
      </div>
    }
  `,
  styleUrl: "../form/cron-fields.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "cron-editor-tray-errors" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronTrayErrors {
  readonly fieldErrors = input.required<CronProps["fieldErrors"]>();
  readonly fields = input.required<readonly CronFieldKey[]>();

  protected readonly errorIdForField = errorIdForField;
  protected readonly errors = computed(() =>
    this.fields().flatMap((field) => {
      const message = this.fieldErrors()[field];
      return message ? [{ field, message }] : [];
    }),
  );
}
