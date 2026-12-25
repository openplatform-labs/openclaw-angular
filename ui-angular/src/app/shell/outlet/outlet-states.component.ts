import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { I18nService } from "../../core/i18n/i18n.service";
import { AgentStartupState, LazyViewError } from "../../shared/ui/lazy-view-error";
import { LoadingState } from "../../shared/ui/loading-state";
import type { RouteOutlet } from "./route-outlet.component";

/**
 * What the outlet shows in place of a page, and the error under a page whose data did not load:
 *
 *     <openclaw-router-outlet #outlet="routeOutlet">
 *       <app-outlet-states [outlet]="outlet" />
 *     </openclaw-router-outlet>
 *
 * For an unknown address it draws nothing, because the page itself says so: `<app-route-not-found>`.
 */
@Component({
  selector: "app-outlet-states",
  imports: [AgentStartupState, LazyViewError, LoadingState],
  template: `
    @let view = outlet().view();
    @if (error(); as shown) {
      <app-lazy-view-error
        [class.whole]="view.kind === 'error'"
        [actionLabel]="reloadingLabel()"
        [busy]="outlet().reloading()"
        [error]="shown.error"
        [hideDetail]="shown.hideDetail"
        [inline]="view.kind === 'page'"
        [stale]="shown.stale"
        (retry)="outlet().retry()"
      />
    } @else if (view.kind === "loading") {
      <app-loading-state [composer]="view.composer" />
    } @else if (view.kind === "startup") {
      <app-agent-startup-state />
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    /* The page area of Chat is a column: the error is in its middle. */
    .whole {
      flex: 1 0 auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OutletStates {
  private readonly i18n = inject(I18nService);

  readonly outlet = input.required<RouteOutlet>();

  protected readonly error = computed(() => {
    const view = this.outlet().view();
    return view.kind === "error" || view.kind === "page" ? view.error : null;
  });
  /** The spinner covers it, so it is for screen readers. */
  protected readonly reloadingLabel = computed(() =>
    this.outlet().reloading() ? this.i18n.t("lazyView.reloading") : undefined,
  );
}
