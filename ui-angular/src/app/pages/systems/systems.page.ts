import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
} from "@angular/core";
import { registerSystemsEnglish } from "@ui/i18n/locales/en-systems.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { registerSidebarContext } from "../../shell/sidebar/session-data/substitutes/sidebar-context-state";
import { SystemsStore } from "./state/systems.store";
import { SystemsSidebar } from "./views/systems-sidebar";
import { SystemsView } from "./views/systems-view";

registerEnglishCatalog(registerSystemsEnglish);

/** The Gateway host, paired machines and cloud devices, with a list of them in the sidebar. */
@Component({
  selector: "app-systems-page",
  imports: [SystemsView],
  template: `<openclaw-systems-page />`,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsPage {
  readonly routeId = input.required<string>();

  constructor() {
    const store = inject(SystemsStore);
    const route = inject(ROUTE_PAGE, { optional: true });
    store.bindPresentation(() => route?.presented() ?? true);
    route?.connect({
      // The page says by itself what loads and what failed.
      status: computed((): RoutePageStatus => ({ kind: "ready" })),
      reload: () => store.refresh("manual"),
    });
    inject(DestroyRef).onDestroy(
      registerSidebarContext("systems", {
        data: () => store,
        loaderPending: () => false,
        view: SystemsSidebar,
      }),
    );
  }
}
