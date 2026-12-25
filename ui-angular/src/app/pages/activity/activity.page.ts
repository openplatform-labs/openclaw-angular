import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import { INTERNAL_ACTIVITY_PATH_PARAM, restoreBridgedRouteLocation } from "@ui/app-route-paths.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { ActivityPageView } from "./activity-page-view";
import { createActivityPageState } from "./state/activity-page-state";

/** What everybody did, the page of a person, and with `?view=run` the evidence of a run. */
@Component({
  selector: "app-activity-page",
  imports: [ActivityPageView],
  template: `<openclaw-activity-page [page]="page" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityPage {
  readonly routeId = input.required<string>();

  protected readonly page = createActivityPageState(inject(APPLICATION_CONTEXT));

  constructor() {
    const route = inject(ROUTE_PAGE, { optional: true });
    // The page itself says what is loading and what failed, beside the filters that change it.
    route?.connect({
      status: signal<RoutePageStatus>({ kind: "ready" }).asReadonly(),
      reload: () => {
        const { context, routeData } = this.page.read();
        if (routeData?.mode === "run") {
          this.page.syncRunInspector(context.gateway, context.gateway.snapshot, true);
        } else {
          this.page.syncSessionActivity("retry");
        }
      },
    });
    effect(() => {
      const location = route?.location();
      if (location) {
        const restored = restoreBridgedRouteLocation(location, INTERNAL_ACTIVITY_PATH_PARAM);
        untracked(() => this.page.setRouteLocation(restored));
      }
    });
  }
}
