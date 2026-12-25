import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouteNotFound } from "../../shell/outlet/route-not-found.component";

@Component({
  selector: "app-not-found-page",
  imports: [RouteNotFound],
  template: `<app-route-not-found />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundPage {
  readonly routeId = input.required<string>();
}
