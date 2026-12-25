import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { pluginTabKey, pluginTabRefFromSearch } from "@ui/app-route-paths.ts";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { PluginPageHost } from "./host/plugin-page-host";
import { pluginPageParams, samePluginPageParams } from "./host/plugin-page-params";

/** `/plugin?plugin=<plugin>&id=<tab>`, or the own address of a tab. */
@Component({
  selector: "app-plugin-route",
  imports: [PluginPageHost],
  template: `
    <openclaw-plugin-page [pluginId]="tab().pluginId" [tabId]="tab().id" [params]="params()" />
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginPage {
  readonly routeId = input.required<string>();

  private readonly basePath = inject(CONTROL_UI_BASE_PATH);
  private readonly location = inject(ROUTE_PAGE).location;
  protected readonly tab = computed(
    () => {
      const { search, pathname } = this.location();
      return pluginTabRefFromSearch(search, pathname, this.basePath);
    },
    { equal: (previous, next) => pluginTabKey(previous) === pluginTabKey(next) },
  );
  protected readonly params = computed(() => pluginPageParams(this.location().search), {
    equal: samePluginPageParams,
  });
}
