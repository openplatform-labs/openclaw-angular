import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { DashboardGalleryFilters } from "@ui/pages/dashboards/gallery-filters.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Button } from "../../shared/ui/button";
import { iconFor } from "../../shared/ui/icons";

/** Without any dashboard: a drawing of one, what to do, and where. */
@Component({
  selector: "app-dashboards-empty",
  imports: [Button, TranslatePipe],
  template: `
    <section class="dashboards-empty" data-dashboards-empty>
      <div class="dashboards-sample" aria-hidden="true">
        <div class="dashboards-sample__tile"><i></i><b>98.2%</b><small>+1.4</small></div>
        <div class="dashboards-sample__tile"><i></i><b>41m</b><small>−6m</small></div>
        <div class="dashboards-sample__tile"><i></i><b>12</b><small>+3</small></div>
        <div class="dashboards-sample__tile dashboards-sample__tile--wide">
          <i></i>
          <svg viewBox="0 0 200 84" preserveAspectRatio="none">
            <path
              class="dashboards-sample__line"
              d="M0 62 C22 58 30 40 50 44 S82 66 104 48 S140 14 160 22 S188 30 200 12"
            />
            <path
              class="dashboards-sample__line dashboards-sample__line--muted"
              d="M0 70 C30 68 44 60 70 62 S120 72 150 58 S184 52 200 46"
            />
          </svg>
        </div>
        <div class="dashboards-sample__tile">
          <i></i>
          <div class="dashboards-sample__bars">
            @for (height of bars; track $index) {
              <span
                [class.dashboards-sample__bar--accent]="$index === 3"
                [style.height.%]="height"
              ></span>
            }
          </div>
        </div>
        <div class="dashboards-sample__tile dashboards-sample__tile--wide">
          <i></i>
          <div class="dashboards-sample__lines"><span></span><span></span><span></span></div>
        </div>
        <div class="dashboards-sample__tile"><i></i><b>7</b></div>
      </div>
      <div class="dashboards-empty__copy" role="status">
        <h2>{{ "dashboardsPage.emptyTitle" | t }}</h2>
        <p>{{ "dashboardsPage.emptyDescription" | t }}</p>
      </div>
      <button
        type="button"
        appButton
        class="dashboards-empty__action"
        kind="primary"
        [icon]="plusIcon"
        (click)="newSession.emit()"
      >
        {{ "dashboardsPage.newSession" | t }}
      </button>
    </section>
  `,
  styleUrl: "./styles/empty.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardsEmpty {
  readonly newSession = output();
  readonly shown = output();
  protected readonly plusIcon = iconFor("plus");
  protected readonly bars = [38, 62, 48, 84, 56, 70];

  constructor() {
    afterNextRender(() => this.shown.emit());
  }
}

/** No dashboard matches the search and the authors. */
@Component({
  selector: "app-dashboards-no-results",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div class="dashboards-no-results" data-dashboards-no-results role="status">
      <span aria-hidden="true"><svg [appIcon]="searchIcon"></svg></span>
      <strong>{{ "dashboardsPage.noResultsTitle" | t }}</strong>
      <span>{{ "dashboardsPage.noResultsDescription" | t }}</span>
    </div>
  `,
  styleUrl: "./styles/empty.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardsNoResults {
  readonly shown = output();
  protected readonly searchIcon = iconFor("search");

  constructor() {
    afterNextRender(() => this.shown.emit());
  }
}

/** Has the shape of the gallery, so that nothing moves when the dashboards arrive. */
@Component({
  selector: "app-dashboards-skeleton",
  imports: [TranslatePipe],
  template: `
    <section class="dashboards-gallery" aria-busy="true">
      <span class="sr-only" role="status">{{ "common.loading" | t }}</span>
      <div class="dashboards-loading" aria-hidden="true" inert>
        @if (view() === "list") {
          <div class="dashboards-list">
            @for (place of places; track place) {
              <div class="dashboard-row">
                <div class="dashboard-row__main">
                  <div class="dashboard-row__thumb skeleton"></div>
                  <div class="dashboard-row__title">
                    <div class="skeleton skeleton-line skeleton-line--long"></div>
                  </div>
                  <div
                    class="dashboard-row__author skeleton skeleton-line skeleton-line--medium"
                  ></div>
                  <div
                    class="dashboard-row__updated skeleton skeleton-line skeleton-line--medium"
                  ></div>
                </div>
              </div>
            }
          </div>
        } @else {
          <div class="dashboards-grid">
            @for (place of places; track place) {
              <div class="dashboard-card">
                <div class="dashboard-card__main">
                  <div class="dashboard-preview skeleton"></div>
                  <div class="dashboard-card__body">
                    <div class="dashboard-card__heading">
                      <div
                        class="skeleton skeleton-line skeleton-line--long dashboards-loading__title"
                      ></div>
                    </div>
                    <div class="dashboard-card__meta">
                      <div class="skeleton skeleton-line skeleton-line--medium"></div>
                    </div>
                  </div>
                </div>
              </div>
            }
          </div>
        }
      </div>
    </section>
  `,
  styleUrls: [
    "./styles/grid.css",
    "./styles/row.css",
    "./styles/card.css",
    "./styles/preview.css",
    "./styles/loading.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardsSkeleton {
  readonly view = input.required<DashboardGalleryFilters["view"]>();
  protected readonly places = [0, 1, 2, 3, 4, 5];
}
