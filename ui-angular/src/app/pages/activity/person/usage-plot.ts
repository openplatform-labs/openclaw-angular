import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  ViewEncapsulation,
} from "@angular/core";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { usageCurve, type PersonUsage } from "@ui/pages/activity/person-usage.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ActivityUsageAxis } from "./usage-axis";
import { formatDay, sessionCountLabel, tokenCountLabel } from "./usage-labels";

registerEnglishCatalog(registerActivityEnglish);

let instances = 0;

/** The tokens of each day as a thin curve. The pointer shows the numbers of a day. */
@Component({
  selector: "app-activity-usage-plot",
  imports: [ActivityUsageAxis, TranslatePipe],
  template: `
    <div
      class="activity-profile__plot"
      [style.--activity-profile-plot-height]="height() + 'px'"
      (pointermove)="point($event)"
      (pointerleave)="hover.set(null)"
    >
      <svg
        class="activity-profile__curve"
        preserveAspectRatio="none"
        aria-hidden="true"
        [attr.viewBox]="'0 0 1000 ' + height()"
      >
        <defs>
          <linearGradient x1="0" y1="0" x2="0" y2="1" [attr.id]="gradientId">
            <stop offset="0" class="activity-profile__curve-stop-top" />
            <stop offset="0.6" class="activity-profile__curve-stop-middle" />
            <stop offset="1" class="activity-profile__curve-stop-bottom" />
          </linearGradient>
        </defs>
        @if (curve().line; as line) {
          <path [attr.d]="curve().area" [attr.fill]="'url(#' + gradientId + ')'" />
          <path class="activity-profile__curve-line" [attr.d]="line" />
        }
      </svg>
      @if (hovered(); as current) {
        <span class="activity-profile__hover-line" [style.left.%]="current.x"></span>
        <span
          class="activity-profile__hover-dot"
          [style.left.%]="current.x"
          [style.top.%]="current.y"
        ></span>
        <span
          class="activity-profile__tip"
          role="status"
          [attr.data-edge]="current.edge"
          [style.left.%]="current.x"
        >
          <b>{{ current.date }}</b>
          @if (current.tokens) {
            <span class="activity-profile__tip-value">{{ current.tokens }}</span>
            <span>{{ current.sessions }}</span>
          } @else {
            <span>{{ "activity.profile.noSessions" | t }}</span>
          }
        </span>
      }
    </div>
    <app-activity-usage-axis [usage]="usage()" [phone]="phone()" />
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityUsagePlot {
  readonly usage = input.required<PersonUsage>();
  readonly phone = input(false);

  protected readonly gradientId = `activity-profile-usage-${(instances += 1)}`;
  protected readonly height = computed(() => (this.phone() ? 32 : 40));
  protected readonly curve = computed(() => usageCurve(this.usage().days, this.height()));
  /** The day under the pointer, until another period is shown. */
  protected readonly hover = linkedSignal<PersonUsage, number | null>({
    source: this.usage,
    computation: () => null,
  });
  protected readonly hovered = computed(() => {
    const index = this.hover();
    const day = index === null ? undefined : this.usage().days[index];
    const point = index === null ? undefined : this.curve().points[index];
    if (!day || !point) {
      return undefined;
    }
    const used = day.sessions > 0 || day.tokens > 0;
    return {
      x: point.x * 100,
      y: point.y * 100,
      edge: point.x < 0.12 ? "start" : point.x > 0.88 ? "end" : null,
      date: formatDay(day.date, { weekday: "long", month: "long", day: "numeric" }),
      tokens: used ? tokenCountLabel(day.tokens) : undefined,
      sessions: used ? sessionCountLabel(day.sessions) : undefined,
    };
  });

  protected point(event: PointerEvent): void {
    if (!(event.currentTarget instanceof Element)) {
      return;
    }
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const last = this.usage().days.length - 1;
    const index = Math.round(((event.clientX - left) / width) * last);
    this.hover.set(Math.max(0, Math.min(last, index)));
  }
}
