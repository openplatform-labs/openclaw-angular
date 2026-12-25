import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import type { CronProps } from "../cron-props";
import { CronFieldRow, CronInput, CronSelect, CronToggleRow } from "../form/cron-fields";
import { errorIdForField, inputIdForField } from "../form/form-fields";
import { CronEventSourceFields } from "./event-source-fields";
import { INTERVAL_UNITS } from "./schedule-controls";

/** What the schedule needs besides its sentence: the event it waits for, and the active hours. */
@Component({
  selector: "app-cron-schedule-details",
  imports: [CronEventSourceFields, CronInput, CronToggleRow, SettingsGroup, TranslatePipe],
  template: `
    @if (props().form.scheduleKind === "on-exit") {
      <p class="cron-help cron-schedule-note">{{ "cron.form.onExitHelp" | t }}</p>
    }
    @if (props().form.scheduleKind === "event") {
      <app-settings-group class="cron-editor-card" data-test-id="cron-event-source">
        <app-cron-event-source-fields [props]="props()" />
      </app-settings-group>
    }
    <app-settings-group class="cron-editor-card">
      <app-cron-toggle-row
        field="activeHoursEnabled"
        [props]="props()"
        [label]="'cron.form.activeHours' | t"
        [help]="'cron.form.activeHoursHelp' | t"
      />
      @if (props().form.activeHoursEnabled) {
        <app-cron-input
          field="activeHoursStart"
          errorKey="activeHoursStart"
          placeholder="09:00"
          [props]="props()"
          [label]="'cron.form.activeHoursStart' | t"
        />
        <app-cron-input
          field="activeHoursEnd"
          errorKey="activeHoursEnd"
          placeholder="17:00"
          [props]="props()"
          [label]="'cron.form.activeHoursEnd' | t"
        />
        <app-cron-input
          field="activeHoursTimezone"
          errorKey="activeHoursTimezone"
          list="cron-tz-suggestions"
          [props]="props()"
          [label]="'cron.form.timezoneOptional' | t"
          [help]="'cron.form.activeHoursTimezoneHelp' | t"
          [placeholder]="'cron.form.timezonePlaceholder' | t"
        />
      }
    </app-settings-group>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronScheduleDetails {
  readonly props = input.required<CronProps>();
}

/** How far the starts of a cron expression are spread out: an amount and its unit. */
@Component({
  selector: "app-cron-stagger-row",
  imports: [CronFieldRow, CronInput, CronSelect, TranslatePipe],
  template: `
    <app-cron-field-row
      [label]="'cron.form.staggerWindow' | t"
      [controlId]="controlId"
      [error]="props().fieldErrors.staggerAmount"
      [errorId]="errorId"
    >
      <div class="cron-inline-controls">
        <app-cron-input
          field="staggerAmount"
          errorKey="staggerAmount"
          inline
          [props]="props()"
          [label]="'cron.form.staggerWindow' | t"
          [disabled]="props().form.scheduleExact"
          [placeholder]="'cron.form.staggerPlaceholder' | t"
        />
        <app-cron-select
          field="staggerUnit"
          inline
          [props]="props()"
          [label]="'cron.form.staggerUnit' | t"
          [disabled]="props().form.scheduleExact"
          [options]="units()"
        />
      </div>
    </app-cron-field-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronStaggerRow {
  readonly props = input.required<CronProps>();

  protected readonly controlId = inputIdForField("staggerAmount");
  protected readonly errorId = errorIdForField("staggerAmount");
  protected readonly units = computed(() =>
    INTERVAL_UNITS.slice(0, 2).map((value) => ({ value, label: t(`cron.form.${value}`) })),
  );
}

/** What the text fields of the form suggest while somebody types. */
@Component({
  selector: "app-cron-suggestion-lists",
  template: `
    @for (list of lists(); track list.id) {
      <datalist [id]="list.id">
        @for (option of list.options; track option) {
          <option [value]="option"></option>
        }
      </datalist>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronSuggestionLists {
  readonly props =
    input.required<
      Pick<
        CronProps,
        | "timezoneSuggestions"
        | "deliveryToSuggestions"
        | "failureAlertToSuggestions"
        | "accountSuggestions"
      >
    >();

  protected readonly lists = computed(() => {
    const props = this.props();
    return [
      { id: "cron-tz-suggestions", options: props.timezoneSuggestions },
      { id: "cron-delivery-to-suggestions", options: props.deliveryToSuggestions },
      { id: "cron-failure-alert-to-suggestions", options: props.failureAlertToSuggestions },
      { id: "cron-delivery-account-suggestions", options: props.accountSuggestions },
    ].filter((list) => list.options.length > 0);
  });
}
