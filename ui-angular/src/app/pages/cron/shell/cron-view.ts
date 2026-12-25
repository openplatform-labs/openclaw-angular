import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, effect, input } from "@angular/core";
import calendar from "@carbon/icons/es/calendar/32.js";
import add from "@carbon/icons/es/add/16.js";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { AutomationResetReviewPanel } from "../../../shared/cards/automation-reset-review";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsSectionHeader } from "../../../shared/settings-kit/settings-section";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { LoadingState } from "../../../shared/ui/loading-state";
import type { CronProps } from "../cron-props";
import { CronRunsSection } from "../runs/run-history";
import { sectionListsItems } from "../state";
import { CronBackRow, CronBanners } from "./controls";

registerEnglishCatalog(registerCronEnglish);

/** What the list and the activity page say above their contents. */
@Component({
  selector: "app-cron-overview-notices",
  imports: [AutomationResetReviewPanel, CronBanners, InlineAlert, TranslatePipe],
  template: `
    @if (props().attached && props().connected && !props().activityOpen && props().gateway) {
      <app-automation-reset-review />
    }
    @if (props().status?.enabled === false) {
      <app-inline-alert
        tone="warning"
        data-test-id="cron-scheduler-banner"
        [heading]="'cron.list.schedulerOff' | t"
        >{{ "cron.runNotStarted.stopped" | t }}</app-inline-alert
      >
    }
    <app-cron-banners [props]="props()" />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronOverviewNotices {
  readonly props = input.required<CronProps>();
}

/** The automations page: the overview, the runs of all automations, or one automation. */
@Component({
  selector: "app-cron-view",
  imports: [
    Button,
    CdsButton,
    CronBackRow,
    CronBanners,
    CronOverviewNotices,
    CronRunsSection,
    IconDirective,
    LazyViewError,
    LoadingState,
    NgComponentOutlet,
    PanelEmptyState,
    SettingsPage,
    SettingsSectionHeader,
    TranslatePipe,
  ],
  template: `
    @switch (view()) {
      @case ("detail") {
        @if (detail.component(); as component) {
          <ng-container *ngComponentOutlet="component; inputs: { props: props() }" />
        } @else if (detail.failure(); as failure) {
          <app-lazy-view-error
            [error]="failure.error"
            [stale]="failure.stale"
            [actionLabel]="'common.retry' | t"
            (retry)="detail.load()"
          />
        } @else {
          <app-loading-state />
        }
      }
      @case ("unresolved") {
        <app-settings-page>
          <app-cron-back-row [props]="props()" />
          <app-cron-banners [props]="props()" />
          @if (!props().error) {
            <app-loading-state />
          }
        </app-settings-page>
      }
      @case ("activity") {
        <section class="cron-page" data-panel-mode="activity">
          <app-settings-page wide>
            <app-cron-back-row [props]="props()" />
            <app-cron-overview-notices [props]="props()" />
            <section class="settings-section" [attr.aria-label]="'cron.list.runHistory' | t">
              <app-settings-section-header [heading]="'cron.list.runHistory' | t" />
              <app-cron-runs-section class="cron-activity" showJobName [props]="props()" />
            </section>
          </app-settings-page>
        </section>
      }
      @case ("list") {
        <div class="notices"><app-cron-overview-notices [props]="props()" /></div>
        @if (list.component(); as component) {
          <ng-container *ngComponentOutlet="component" />
        } @else if (list.failure(); as failure) {
          <app-lazy-view-error
            [error]="failure.error"
            [stale]="failure.stale"
            (retry)="list.load()"
          />
        } @else {
          <app-loading-state />
        }
      }
      @default {
        <div class="notices"><app-cron-overview-notices [props]="props()" /></div>
        <div class="overview cron-overview-empty">
          <app-panel-empty-state
            [icon]="calendar"
            [heading]="heading()"
            [description]="props().listError ?? ('cron.list.emptyHint' | t)"
          >
            @if (props().listError) {
              <cds-button
                data-panel-action
                kind="tertiary"
                size="sm"
                data-test-id="cron-list-retry"
                (click)="props().onRefresh()"
                >{{ "common.retry" | t }}</cds-button
              >
            } @else {
              @if (canCreate()) {
                <cds-button
                  data-panel-action
                  size="sm"
                  data-test-id="cron-new-task"
                  (click)="props().onOpenCreate()"
                  ><span>{{ "cron.list.newTask" | t }}</span
                  ><svg slot="icon" [appIcon]="add"></svg
                ></cds-button>
              }
              @if (!sidebarLists()) {
                <a data-panel-action appButton data-app-route kind="ghost" href="?activity">{{
                  "cron.list.runHistory" | t
                }}</a>
              }
            }
          </app-panel-empty-state>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .notices {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      width: 100%;
      max-width: 760px;
      margin: var(--space-3) auto 0;
      padding-inline: var(--space-4);

      &:not(:has(app-inline-alert)) {
        display: none;
      }
    }

    .overview {
      display: grid;
      min-height: min(60vh, 520px);
    }

    @media (max-width: 640px) {
      .notices {
        padding-inline: 0;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronView {
  readonly props = input.required<CronProps>();

  protected readonly add = add;
  protected readonly calendar = calendar;
  protected readonly detail = lazyComponent(() => import("./detail").then((m) => m.CronDetail));
  protected readonly list = lazyComponent(() =>
    import("./embedded-list").then((m) => m.CronEmbeddedList),
  );
  protected readonly sidebarLists = computed(() => sectionListsItems("automations"));
  protected readonly canCreate = computed(() => this.props().canCreate ?? this.props().canManage);

  protected readonly view = computed(() => {
    const { activityOpen, connected, createOpen, editingJob, listError, listsJobs, unresolvedJob } =
      this.props();
    if (editingJob || createOpen) return "detail";
    if (unresolvedJob && connected && !listError) return "unresolved";
    if (activityOpen) return "activity";
    return listsJobs ? "list" : "empty";
  });
  /** With automations beside it in the sidebar, the page only says where one is. */
  protected readonly heading = computed(() => {
    const { jobs, listError } = this.props();
    return t(
      listError || (jobs.length > 0 && this.sidebarLists()) ? "tabs.cron" : "cron.list.emptyTitle",
    );
  });

  constructor() {
    effect(() => {
      const view = this.view();
      if (view === "detail") this.detail.load();
      if (view === "list") this.list.load();
    });
  }
}
