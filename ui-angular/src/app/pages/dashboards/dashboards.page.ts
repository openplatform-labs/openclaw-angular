import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { UnavailablePage } from "../../shared/ui/unavailable-page";

/** Tasks with a saved dashboard, which is not part of the first release. */
@Component({
  selector: "openclaw-dashboards-page",
  imports: [TranslatePipe, UnavailablePage],
  template: `<app-unavailable-page [heading]="'tabs.dashboards' | t" />`,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardsPage {
  readonly routeId = input.required<string>();
}
