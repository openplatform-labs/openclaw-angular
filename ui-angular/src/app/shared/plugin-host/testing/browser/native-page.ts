import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { pluginTabKey, pluginTabRefFromSearch } from "@ui/app-route-paths.ts";
import { resolveWorkboardRouteLocation } from "@ui/pages/workboard/route-location.ts";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { ROUTE_PAGE } from "../../../../shell/outlet/route-page";
import { LoadingState } from "../../../ui/loading-state";
import { injectPlugins, PluginView } from "../../index";

/** Test support only: the page of a native plugin, for `mock/screens.mjs --component`. */
@Component({
  selector: "app-native-plugin-page",
  imports: [LoadingState, PluginView],
  template: `
    @if (registered()) {
      <openclaw-plugin-view kind="pages" [contributionKey]="key()" [props]="params()" />
    } @else {
      <app-loading-state />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class NativePluginPage {
  readonly routeId = input.required<string>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly route = inject(ROUTE_PAGE);
  private readonly plugins = injectPlugins();
  protected readonly key = computed(() => {
    if (this.routeId() === "workboard") return "workboard/workboard";
    const { search, pathname } = this.route.location();
    return pluginTabKey(pluginTabRefFromSearch(search, pathname, this.context.basePath));
  });
  protected readonly params = computed(() => {
    const location = this.route.location();
    const params = Object.fromEntries(
      [...new URLSearchParams(location.search)].flatMap(([name, value]) =>
        name.startsWith("p.") ? [[name.slice(2), value]] : [],
      ),
    );
    if (this.routeId() !== "workboard") return params;
    const { boardFilter } = resolveWorkboardRouteLocation(location, this.context.basePath);
    return { ...params, boardId: boardFilter };
  });
  protected readonly registered = computed(() =>
    this.plugins()
      ?.registrations("pages")
      .some(({ key }) => key === this.key()),
  );
}
