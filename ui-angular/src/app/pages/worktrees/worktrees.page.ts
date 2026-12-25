import { ChangeDetectionStrategy, Component, inject, input, signal } from "@angular/core";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { WorktreesState } from "./state/worktrees-state.service";
import { WorktreesView } from "./view/worktrees-view";

registerEnglishCatalog(registerSessionOrganizationEnglish);

@Component({
  selector: "app-worktrees-page",
  imports: [WorktreesView],
  providers: [WorktreesState],
  template: `<openclaw-worktrees-page />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorktreesPage {
  readonly routeId = input.required<string>();

  constructor() {
    const state = inject(WorktreesState);
    inject(ROUTE_PAGE, { optional: true })?.connect({
      // The list says by itself what is loading and what failed.
      status: signal<RoutePageStatus>({ kind: "ready" }),
      reload: () => state.load(),
    });
  }
}
