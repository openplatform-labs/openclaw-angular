import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { registerDashboardsEnglish } from "@ui/i18n/locales/en-dashboards.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  DashboardGalleryFilters,
  DashboardsRouteData,
} from "@ui/pages/dashboards/gallery-filters.ts";
import type { DashboardReturnRequest } from "@ui/pages/dashboards/gallery-return.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { HubPageHeader } from "../../shared/settings-kit/hub-page-header";
import { SettingsPage, SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { Button } from "../../shared/ui/button";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { DashboardAuthorChip } from "./dashboard-author-chip";
import { DashboardAuthorFilter } from "./dashboard-author-filter";
import { DashboardDisplayMenu } from "./dashboard-display-menu";
import { DashboardGrid } from "./dashboard-grid";
import { DashboardSearch } from "./dashboard-search";
import {
  dashboardAuthors,
  dashboardGroups,
  type GalleryHandlers,
  visibleDashboardRows,
} from "./gallery-data";
import { DashboardsEmpty, DashboardsNoResults, DashboardsSkeleton } from "./gallery-placeholders";

registerEnglishCatalog(registerDashboardsEnglish);

/** The gallery of dashboards as the page gives it, with search, authors and display in its header. */
@Component({
  selector: "app-dashboards-view",
  imports: [
    Button,
    DashboardAuthorChip,
    DashboardAuthorFilter,
    DashboardDisplayMenu,
    DashboardGrid,
    DashboardSearch,
    DashboardsEmpty,
    DashboardsNoResults,
    DashboardsSkeleton,
    HubPageHeader,
    InlineAlert,
    SettingsPage,
    SettingsWorkspace,
    TranslatePipe,
  ],
  template: `
    @let list = data()?.result ? data() : undefined;
    @let selfId = gatewaySnapshot()?.selfUser?.id;
    <app-hub-page-header
      class="dashboards-header"
      active="dashboards"
      wide
      docsUrl="https://docs.openclaw.ai/web/dashboards"
    >
      @if (hasRows()) {
        <div class="dashboards-tools" data-header-action>
          <app-dashboard-search
            [query]="filters().query"
            (queryChange)="handlers().onFilterChange({ query: $event })"
          />
          <app-dashboard-author-filter
            [authors]="authors()"
            [selected]="filters().ownerIds"
            [selfId]="selfId"
            [handlers]="handlers()"
          />
          <app-dashboard-display-menu [filters]="filters()" [handlers]="handlers()" />
        </div>
      }
    </app-hub-page-header>
    <app-settings-workspace>
      <app-settings-page wide>
        @if (!data()?.result && !data()?.error) {
          <app-dashboards-skeleton [view]="filters().view" />
        }
        @if (error(); as error) {
          <app-inline-alert tone="danger" class="dashboards-error">
            <span>{{ error }}</span>
            @if (list) {
              <br />
              <strong>{{ "common.staleData" | t }}</strong>
            }
            <button
              appButton
              data-alert-action
              type="button"
              kind="tertiary"
              (click)="retry.emit()"
            >
              {{ "common.retry" | t }}
            </button>
          </app-inline-alert>
        }
        @if (list) {
          @if (!hasRows()) {
            <app-dashboards-empty
              (newSession)="handlers().onNavigate?.('new-session')"
              (shown)="returnUnavailable()"
            />
          } @else {
            <section class="dashboards-gallery" [attr.aria-label]="'tabs.dashboards' | t">
              <app-dashboard-author-chip
                [authors]="authors()"
                [selected]="filters().ownerIds"
                [selfId]="selfId"
                [handlers]="handlers()"
              />
              @if (groups(); as groups) {
                <app-dashboard-grid
                  [data]="list"
                  [groups]="groups"
                  [view]="filters().view"
                  [returnEntry]="returnEntry()"
                  [handlers]="handlers()"
                  [gatewaySnapshot]="gatewaySnapshot()"
                />
              } @else {
                <app-dashboards-no-results (shown)="returnUnavailable()" />
              }
            </section>
          }
        }
      </app-settings-page>
    </app-settings-workspace>
  `,
  styleUrl: "./styles/gallery.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardsView {
  readonly data = input<DashboardsRouteData>();
  readonly filters = input.required<DashboardGalleryFilters>();
  readonly returnEntry = input<DashboardReturnRequest>();
  readonly handlers = input.required<GalleryHandlers>();
  readonly gatewaySnapshot = input<ApplicationGatewaySnapshot>();
  readonly retry = output();

  protected readonly hasRows = computed(() => Boolean(this.data()?.result?.sessions.length));
  protected readonly error = computed(() => {
    const error = this.data()?.error;
    return error ? formatUiError(t("dashboardsPage.loadError", { error })) : undefined;
  });
  protected readonly authors = computed(() => {
    const data = this.data();
    return data ? dashboardAuthors(data) : [];
  });
  private readonly selfId = computed(() => this.gatewaySnapshot()?.selfUser?.id);
  /** Null without a match. */
  protected readonly groups = computed(() => {
    const data = this.data();
    const rows = data ? visibleDashboardRows(data, this.filters()) : [];
    return data && rows.length > 0
      ? dashboardGroups(data, rows, this.filters().group, this.selfId())
      : null;
  });

  protected returnUnavailable(): void {
    this.handlers().onReturnComplete?.(this.returnEntry(), "unavailable");
  }
}
