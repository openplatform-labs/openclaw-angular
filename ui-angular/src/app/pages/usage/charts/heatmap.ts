import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { createMsFormatter, formatNumber } from "@ui/lib/reactive/format.ts";
import { formatFullDate } from "@ui/pages/usage/metrics.ts";
import type { CostDailyEntry } from "@ui/pages/usage/usage-state-types.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { buildHeatmap, heatmapFits } from "./heatmap.model";

const CELL = 11;
const GAP = 3;
const PITCH = CELL + GAP;
const LEFT = 30;
const TOP = 18;
const LEVELS = [0, 1, 2, 3, 4] as const;
/** Every second day of the week has a label. The dates are in a week that starts on a Sunday. */
const WEEKDAYS = [1, 3, 5].map((row) => ({ row, utcDay: Date.UTC(2023, 11, 31 + row) }));

const sameList = <T>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/** Tokens per day of the last year as a grid of weeks. It is not there for short ranges. */
@Component({
  selector: "app-usage-heatmap",
  imports: [SettingsSection, TranslatePipe],
  template: `
    @if (visible()) {
      <app-settings-section
        [heading]="'usage.heatmap.title' | t"
        [description]="'usage.heatmap.subtitle' | t"
      >
        <div data-section-action class="usage-heatmap__legend" aria-hidden="true">
          <span>{{ "usage.heatmap.less" | t }}</span>
          @for (level of levels; track level) {
            <span class="usage-heatmap__swatch" [class]="'usage-heatmap__cell--l' + level"></span>
          }
          <span>{{ "usage.heatmap.more" | t }}</span>
        </div>
        <div class="usage-heatmap">
          <svg
            class="usage-heatmap__svg"
            role="group"
            [attr.viewBox]="frame().left + ' 0 ' + frame().width + ' ' + height"
            [style.--usage-heatmap-width.px]="frame().width"
            [attr.aria-label]="'usage.heatmap.title' | t"
          >
            @for (month of months(); track month.column) {
              <text
                class="usage-heatmap__month"
                y="10"
                direction="ltr"
                [attr.x]="month.x"
                [attr.dx]="month.offset"
                [attr.text-anchor]="month.offset ? 'end' : 'start'"
              >
                {{ month.label }}
              </text>
            }
            @for (weekday of weekdays(); track weekday.y) {
              <text class="usage-heatmap__weekday" [attr.x]="weekdayX" [attr.y]="weekday.y">
                {{ weekday.label }}
              </text>
            }
            @for (cell of cells(); track cell.date) {
              <rect
                class="usage-heatmap__cell"
                rx="2.5"
                role="img"
                [class]="'usage-heatmap__cell--l' + cell.level"
                [attr.width]="size"
                [attr.height]="size"
                [attr.x]="cell.x"
                [attr.y]="cell.y"
                [attr.data-tooltip]="cell.label"
                [attr.aria-label]="cell.label"
              />
            }
          </svg>
        </div>
      </app-settings-section>
    }
  `,
  styleUrl: "./heatmap.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageHeatmap {
  readonly daily = input.required<readonly CostDailyEntry[]>();
  readonly startDate = input.required<string>();
  readonly endDate = input.required<string>();

  private readonly i18n = inject(I18nService);
  protected readonly levels = LEVELS;
  protected readonly size = CELL;
  protected readonly height = TOP + 7 * PITCH;
  protected readonly weekdayX = LEFT - 6;

  protected readonly visible = computed(
    () => this.daily().length > 0 && heatmapFits(this.startDate(), this.endDate()),
  );
  private readonly heatmap = computed(() =>
    buildHeatmap(this.daily(), this.startDate(), this.endDate()),
  );
  private readonly monthStarts = computed(() => this.heatmap().months, { equal: sameList });
  /** The first month has too little room when the next one begins within three weeks. */
  private readonly leadWeeks = computed(() => {
    const next = this.monthStarts().findIndex((month, index) => index > 0 && month !== null);
    return next > 0 && next < 4 ? next : 0;
  });
  protected readonly frame = computed(() => {
    const months = this.monthStarts();
    const left = this.leadWeeks() === 1 ? -PITCH : 0;
    const last = months.findLastIndex((month) => month !== null);
    return { left, width: LEFT + Math.max(months.length, last + 4) * PITCH - left };
  });
  protected readonly months = computed(() => {
    const format = createMsFormatter({ month: "short", timeZone: "UTC" });
    const lead = this.leadWeeks();
    return this.monthStarts().flatMap((month, column) =>
      month === null
        ? []
        : [
            {
              column,
              label: format(month),
              x: LEFT + column * PITCH,
              offset: column === 0 && lead ? lead * PITCH - GAP : 0,
            },
          ],
    );
  });
  protected readonly weekdays = computed(() => {
    const format = createMsFormatter({ weekday: "short", timeZone: "UTC" });
    return WEEKDAYS.map(({ row, utcDay }) => ({
      label: format(utcDay),
      y: TOP + row * PITCH + CELL - 2,
    }));
  });

  private readonly dates = computed(() => this.heatmap().cells.map((cell) => cell.date), {
    equal: sameList,
  });
  /** Apart from the tokens, because formatting a year of dates is slow. */
  private readonly dateLabels = computed(() => {
    this.i18n.locale();
    return this.dates().map(formatFullDate);
  });
  protected readonly cells = computed(() => {
    const dates = this.dateLabels();
    return this.heatmap().cells.map(({ date, tokens, level, column, row }, index) => ({
      date,
      level,
      x: LEFT + column * PITCH,
      y: TOP + row * PITCH,
      label: `${dates[index] ?? date} · ${this.i18n.t("usage.heatmap.cellTokens", {
        tokens: formatNumber(tokens, { maximumFractionDigits: 0 }),
      })}`,
    }));
  });
}
