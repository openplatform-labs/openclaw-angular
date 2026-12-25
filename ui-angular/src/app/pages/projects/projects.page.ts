import { ChangeDetectionStrategy, Component, inject, input, signal } from "@angular/core";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { ProjectsState } from "./state/projects-state.service";
import { ProjectsView } from "./view/projects-view";

registerEnglishCatalog(registerSessionOrganizationEnglish);

@Component({
  selector: "app-projects-page",
  imports: [ProjectsView],
  providers: [ProjectsState],
  template: `<openclaw-projects-page />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsPage {
  readonly routeId = input.required<string>();

  constructor() {
    const state = inject(ProjectsState);
    inject(ROUTE_PAGE, { optional: true })?.connect({
      // The list says by itself what is loading and what failed.
      status: signal<RoutePageStatus>({ kind: "ready" }),
      reload: () => state.load(),
    });
  }
}
