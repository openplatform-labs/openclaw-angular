import { ChangeDetectionStrategy, Component, inject, input, signal } from "@angular/core";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { SessionsPageStore } from "./state";
import { SessionsView } from "./view/sessions-view";

registerEnglishCatalog(registerSessionOrganizationEnglish);

@Component({
  selector: "app-sessions-page",
  imports: [SessionsView],
  providers: [SessionsPageStore],
  template: `<openclaw-sessions-page />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionsPage {
  readonly routeId = input.required<string>();

  constructor() {
    const store = inject(SessionsPageStore);
    inject(ROUTE_PAGE, { optional: true })?.connect({
      // The list says by itself what is loading and what failed.
      status: signal<RoutePageStatus>({ kind: "ready" }),
      reload: () => store.refresh(),
    });
  }
}
