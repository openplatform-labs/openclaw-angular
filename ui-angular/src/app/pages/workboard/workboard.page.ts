import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import {
  resolveWorkboardRouteLocation,
  workboardRouteLocation,
} from "@ui/pages/workboard/route-location.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { PluginPageHost } from "../plugin/host/plugin-page-host";
import { pluginPageParams, samePluginPageParams } from "../plugin/host/plugin-page-params";

/**
 * `/workboard/<board>`: the page that the Workboard plugin registers, a new one for each board.
 * core/routing/canonical-location.ts rewrites the older addresses of a board.
 */
@Component({
  selector: "openclaw-workboard-page",
  imports: [PluginPageHost, TranslatePipe],
  template: `
    @for (board of [pathname()]; track board) {
      <openclaw-plugin-page
        pluginId="workboard"
        tabId="workboard"
        [params]="params()"
        [label]="'tabs.workboard' | t"
      />
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkboardPage {
  readonly routeId = input.required<string>();

  private readonly basePath = inject(CONTROL_UI_BASE_PATH);
  private readonly location = inject(ROUTE_PAGE).location;
  protected readonly pathname = computed(() => workboardRouteLocation(this.location()).pathname);
  protected readonly params = computed(
    () => {
      const { boardFilter, search } = resolveWorkboardRouteLocation(this.location(), this.basePath);
      return { ...pluginPageParams(search), boardId: boardFilter };
    },
    { equal: samePluginPageParams },
  );
}
