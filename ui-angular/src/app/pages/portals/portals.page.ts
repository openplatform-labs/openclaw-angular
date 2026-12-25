import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { readPortalsRoute } from "@ui/pages/portals/portals-route-search.ts";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { PortalsView } from "./views/portals-view";

/** The address names the portal and whether it fills the page. */
@Component({
  selector: "app-portals-page",
  imports: [PortalsView],
  template: `
    <openclaw-portals-page [routePortalId]="target().portalId" [expanded]="target().expanded" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalsPage {
  readonly routeId = input.required<string>();

  private readonly route = inject(ROUTE_PAGE, { optional: true });
  private readonly view = viewChild.required(PortalsView);
  protected readonly target = computed(() =>
    readPortalsRoute({ search: this.route?.location().search ?? "" }),
  );

  constructor() {
    this.route?.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        this.target();
        return { kind: "ready" };
      }),
      reload: () => this.view().model.loadPresentation(),
    });
  }
}
