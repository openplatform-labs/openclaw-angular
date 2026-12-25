import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { createPresenceActivityLifecycle } from "@ui/lib/presence-activity-lifecycle.ts";
import { projectPresencePayload } from "@ui/lib/presence-users.ts";
import { projectGateway } from "@ui/lib/reactive/application.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { SessionActivityFilters } from "@ui/pages/activity/session-activity.ts";
import { ACTIVITY_SUMMARY_ENSURE_METHOD } from "@ui/pages/activity/session-activity-owner.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { HubPageHeader } from "../../shared/settings-kit/hub-page-header";
import { SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { iconFor } from "../../shared/ui/icons";
import { LoadingState } from "../../shared/ui/loading-state";
import { reportShellLayout } from "../../shell/frame/page-layout";
import { SessionActivityView, type SessionActivityViewProps } from "./feed/session-activity-view";
import { RunInspector } from "./run/run-inspector";
import type { ActivityPageState } from "./state/activity-page-state";

registerEnglishCatalog(registerActivityEnglish);

/** Shows the state of the page: the feed, a person or a run. */
@Component({
  selector: "openclaw-activity-page",
  imports: [
    HubPageHeader,
    IconDirective,
    LoadingState,
    RunInspector,
    SessionActivityView,
    SettingsWorkspace,
    TranslatePipe,
  ],
  templateUrl: "./activity-page-view.html",
  styleUrl: "./styles/activity-page.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityPageView {
  readonly page = input.required<ActivityPageState>();

  protected readonly backIcon = iconFor("arrowLeft");
  private readonly presentationTime = signal(Date.now());

  // The state is one object that changes in place.
  protected readonly state = computed(() => this.page().read(), { equal: () => false });
  protected readonly context = computed(() => this.state().context);
  private readonly snapshot = computed(
    () => projectGateway(this.context().gateway).read().snapshot,
  );
  protected readonly connected = computed(() => this.snapshot().phase === "connected");
  protected readonly route = computed(
    () => this.state().routeData ?? this.state().presentedRoute?.data,
  );
  protected readonly location = computed(
    () => this.state().routeLocation ?? this.state().presentedRoute?.location,
  );
  protected readonly sessionRoute = computed(() => {
    const route = this.route();
    return route?.mode === "sessions" ? route : undefined;
  });
  protected readonly runRoute = computed(() => {
    const route = this.route();
    return route?.mode === "run" ? route : undefined;
  });
  protected readonly pending = computed(
    () => !this.state().routeData || !this.state().routeLocation,
  );
  /** A person has a page of their own, with a way back instead of the header. */
  protected readonly profile = computed(() => Boolean(this.sessionRoute()?.filters.personId));
  protected readonly sessionsHref = computed(() =>
    pathForRoute("activity", this.context().basePath),
  );
  private readonly presence = computed(
    () => projectPresencePayload(this.state().presencePayload).users,
  );

  private readonly retry = () => this.page().syncSessionActivity("retry");
  private readonly retryRunning = () => void this.page().read().sessionActivity.retryRunning();
  private readonly retrySummary = (row: GatewaySessionRow) =>
    this.page().read().sessionActivity.retrySummary(row);
  private readonly changeFilters = (filters: SessionActivityFilters) => {
    const { context, sessionActivity } = this.page().read();
    const location = this.location();
    if (location) {
      context.navigate(
        "activity",
        sessionActivity.locationForFilters(filters, location, context.basePath, this.presence()),
      );
    }
  };

  protected readonly feed = computed((): SessionActivityViewProps | undefined => {
    const route = this.sessionRoute();
    if (!route) {
      return undefined;
    }
    const { sessionActivity } = this.state();
    const snapshot = this.snapshot();
    return {
      filters: {
        ...route.filters,
        personId: sessionActivity.resolvedPersonId ?? route.filters.personId,
      },
      searchInputValue: new URLSearchParams(this.location()?.search).get("q") ?? "",
      presenceViewers: this.presence(),
      presentationRevision:
        this.page().revision() + this.page().agents.revision() + this.presentationTime(),
      result: sessionActivity.result,
      read: sessionActivity.read,
      loading: this.pending(),
      reserveProfile:
        this.profile() && (sessionActivity.loading || snapshot.phase === "connecting"),
      retrying: sessionActivity.retrying,
      error: sessionActivity.error,
      denied: sessionActivity.denied,
      runningLimit: sessionActivity.runningLimit,
      runningExtras: sessionActivity.runningExtras,
      runningUnavailable: sessionActivity.runningUnavailable,
      runningRetrying: sessionActivity.runningRetrying,
      initialReadPending: sessionActivity.initialReadPending,
      recentPending: sessionActivity.recentPending,
      onRunningRetry: this.retryRunning,
      onRetry: this.retry,
      onSummaryRetry: canCallGatewayMethod(
        snapshot,
        ACTIVITY_SUMMARY_ENSURE_METHOD,
        "operator.write",
        { requireAdvertisement: false },
      )
        ? this.retrySummary
        : undefined,
      onFiltersChange: this.changeFilters,
    };
  });

  constructor() {
    reportShellLayout(() => ({
      activityPage: true,
      ...(this.profile() ? { hubHeader: true } : {}),
    }));

    // Somebody counts as idle after a while, which no message says.
    const lifecycle = createPresenceActivityLifecycle(
      () => this.presence(),
      () => this.presentationTime.set(Date.now()),
    );
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const stop = this.page().subscribe(() => lifecycle.sync());
      lifecycle.connect();
      destroyRef.onDestroy(() => {
        stop();
        lifecycle.disconnect();
      });
    });
  }

  protected retryRun(): void {
    const { gateway } = this.context();
    this.page().syncRunInspector(gateway, gateway.snapshot, true);
  }
}
