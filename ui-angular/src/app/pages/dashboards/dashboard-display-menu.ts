import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { DashboardGalleryFilters } from "@ui/pages/dashboards/gallery-filters.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../shared/floating/popover";
import {
  SettingsSelect,
  type SettingsSelectOption,
} from "../../shared/settings-kit/settings-select";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import type { GalleryHandlers } from "./gallery-data";

/** Cards or rows, the order and the groups of the gallery. */
@Component({
  selector: "app-dashboard-display-menu",
  imports: [
    IconButton,
    IconDirective,
    Popover,
    PopoverBody,
    PopoverTrigger,
    SettingsSelect,
    TranslatePipe,
  ],
  template: `
    <button
      appIconButton
      class="dashboards-display__trigger"
      [icon]="displayIcon"
      [label]="'dashboardsPage.display' | t"
      [appPopoverTrigger]="popover"
    ></button>
    <app-popover
      #popover
      transient
      panelId="dashboards-display"
      panelClass="dashboards-display"
      placement="bottom-end"
      [label]="'dashboardsPage.display' | t"
    >
      <ng-template appPopoverBody>
        <div
          class="dashboards-display__views"
          role="group"
          [attr.aria-label]="'dashboardsPage.display' | t"
        >
          @for (entry of views(); track entry.view) {
            <button
              type="button"
              class="dashboards-display__view"
              [attr.aria-pressed]="filters().view === entry.view"
              (click)="handlers().onFilterChange({ view: entry.view })"
            >
              <svg [appIcon]="entry.icon"></svg>
              {{ entry.label }}
            </button>
          }
        </div>
        <div class="dashboards-display__row">
          <span aria-hidden="true">{{ "dashboardsPage.ordering" | t }}</span>
          <app-settings-select
            [label]="'dashboardsPage.ordering' | t"
            [options]="orders()"
            [value]="filters().sort"
            (valueChange)="handlers().onFilterChange({ sort: $event })"
          />
        </div>
        <div class="dashboards-display__row">
          <span aria-hidden="true">{{ "dashboardsPage.grouping" | t }}</span>
          <app-settings-select
            [label]="'dashboardsPage.grouping' | t"
            [options]="groupings()"
            [value]="filters().group"
            (valueChange)="handlers().onFilterChange({ group: $event })"
          />
        </div>
      </ng-template>
    </app-popover>
  `,
  styleUrl: "./styles/display-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardDisplayMenu {
  readonly filters = input.required<DashboardGalleryFilters>();
  readonly handlers = input.required<GalleryHandlers>();

  protected readonly displayIcon = iconFor("slidersHorizontal");
  protected readonly views = computed(
    () =>
      [
        { view: "grid", icon: iconFor("layoutGrid"), label: t("dashboardsPage.viewGrid") },
        { view: "list", icon: iconFor("list"), label: t("dashboardsPage.viewList") },
      ] as const,
  );
  protected readonly orders = computed(
    (): SettingsSelectOption<DashboardGalleryFilters["sort"]>[] => [
      { value: "updated", label: t("dashboardsPage.sortUpdated") },
      { value: "title", label: t("dashboardsPage.sortTitle") },
    ],
  );
  protected readonly groupings = computed(
    (): SettingsSelectOption<DashboardGalleryFilters["group"]>[] => [
      { value: "none", label: t("dashboardsPage.groupNone") },
      { value: "updated", label: t("dashboardsPage.groupUpdated") },
      { value: "author", label: t("dashboardsPage.groupAuthor") },
    ],
  );
}
