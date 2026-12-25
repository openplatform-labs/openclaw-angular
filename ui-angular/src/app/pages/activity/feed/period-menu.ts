import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  ACTIVITY_TIME_FILTERS,
  TIME_LABELS,
  timeFilterDays,
  type ActivityTimeFilter,
} from "@ui/pages/activity/session-activity.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerActivityEnglish);

/** How far back the list goes. */
@Component({
  selector: "app-activity-period-menu",
  imports: [IconDirective, Menu, MenuTrigger, TranslatePipe],
  template: `
    <button
      type="button"
      class="activity-feed__select activity-feed__period-trigger"
      [appMenuTrigger]="menu"
    >
      <span class="activity-feed__period-full">{{ labels[time()] | t }}</span>
      <span class="activity-feed__period-compact">{{
        "activity.profile.days" | t: { count: days() }
      }}</span>
      <svg [appIcon]="chevron"></svg>
    </button>
    <app-menu
      #menu
      placement="bottom-end"
      panelClass="activity-feed__period"
      [label]="'activity.profile.period' | t"
      [items]="items()"
      (itemSelect)="select($event.detail.id)"
    />
  `,
  styleUrl: "../styles/controls.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "activity-feed__period-control" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityPeriodMenu {
  readonly time = input.required<ActivityTimeFilter>();
  readonly timeChange = output<ActivityTimeFilter>();

  protected readonly labels = TIME_LABELS;
  protected readonly chevron = iconFor("chevronDown");
  protected readonly days = computed(() => String(timeFilterDays(this.time())));
  protected readonly items = computed(() =>
    ACTIVITY_TIME_FILTERS.map((time): MenuItem => ({
      id: time,
      label: t(TIME_LABELS[time]),
      type: "radio",
      checked: time === this.time(),
    })),
  );

  protected select(id: string): void {
    const time = ACTIVITY_TIME_FILTERS.find((value) => value === id);
    if (time) {
      this.timeChange.emit(time);
    }
  }
}
