import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type {
  DashboardGalleryFilters,
  DashboardsRouteData,
} from "@ui/pages/dashboards/gallery-filters.ts";
import type { DashboardReturnRequest } from "@ui/pages/dashboards/gallery-return.ts";
import { SessionOwnerChip } from "../../shared/identity/session-owner-chip";
import { DashboardEntry } from "./dashboard-entry";
import type { DashboardGroup, GalleryHandlers } from "./gallery-data";
import { createGalleryWindow } from "./gallery-window";

/** The dashboards as cards or rows, in groups. A long gallery is drawn in parts. */
@Component({
  selector: "app-dashboard-grid",
  imports: [DashboardEntry, SessionOwnerChip],
  template: `
    @let height = window.height();
    <div
      #gallery
      [style.position]="height === null ? null : 'relative'"
      [style.height.px]="height"
      (focusout)="window.focusLeft($event)"
    >
      @for (visible of window.groups(); track visible.key) {
        @let group = visible.group;
        <section
          class="dashboards-group"
          [attr.data-dashboard-group]="visible.key"
          [style.position]="visible.place ? 'absolute' : null"
          [style.top]="visible.place?.top"
          [style.width]="visible.place ? '100%' : null"
          [style.margin-top]="visible.place ? '0' : null"
          [style.padding-top]="visible.place?.paddingTop"
        >
          @if (group.label) {
            <h3 class="dashboards-group__heading">
              @if (group.author; as author) {
                <openclaw-session-owner-chip [owner]="author.avatar" size="row" />
                <span [title]="author.label">{{ group.label }}</span>
              } @else {
                {{ group.label }}
              }
            </h3>
          }
          <div
            role="list"
            [class]="view() === 'list' ? 'dashboards-list' : 'dashboards-grid'"
            [style.position]="visible.place ? 'relative' : null"
            [style.height]="visible.place?.height"
          >
            @for (row of visible.rows; track row.key) {
              @let place = window.place(row.key, visible.bodyStart);
              <div
                class="dashboards-grid__item"
                role="listitem"
                [attr.aria-posinset]="window.position(row.key)"
                [attr.aria-setsize]="window.rowCount()"
                [style.position]="place ? 'absolute' : null"
                [style.top]="place?.top"
                [style.inset-inline-start]="place?.start"
                [style.width]="place?.width"
                [style.height]="place?.height"
                (focusin)="window.focusRow(row.key)"
              >
                <app-dashboard-entry
                  [variant]="view() === 'list' ? 'row' : 'card'"
                  [data]="data()"
                  [row]="row"
                  [handlers]="handlers()"
                  [gatewaySnapshot]="gatewaySnapshot()"
                />
              </div>
            }
          </div>
        </section>
      }
    </div>
  `,
  styleUrl: "./styles/grid.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardGrid {
  readonly data = input.required<DashboardsRouteData>();
  readonly groups = input.required<DashboardGroup[]>();
  readonly view = input.required<DashboardGalleryFilters["view"]>();
  readonly returnEntry = input<DashboardReturnRequest>();
  readonly handlers = input.required<GalleryHandlers>();
  readonly gatewaySnapshot = input<ApplicationGatewaySnapshot>();

  private readonly gallery = viewChild.required<ElementRef<HTMLElement>>("gallery");
  protected readonly window = createGalleryWindow({
    groups: this.groups,
    view: this.view,
    returnEntry: this.returnEntry,
    handlers: this.handlers,
    gallery: () => this.gallery().nativeElement,
  });
}
