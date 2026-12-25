import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { pathForRoute, pluginTabForLocation, pluginTabRefFromSearch } from "@ui/app-route-paths.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { Button } from "../../shared/ui/button";
import { LoadingState } from "../../shared/ui/loading-state";
import { UnavailablePage } from "../../shared/ui/unavailable-page";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { isLogbookTab, LogbookHost } from "./logbook/logbook-host";

/**
 * The page of a plugin. This version cannot host one, neither a frame nor a native view, and says so
 * for the plugins that have a tab. The others get the reason of ui/src.
 */
@Component({
  selector: "openclaw-plugin-page",
  imports: [Button, LoadingState, LogbookHost, TranslatePipe, UnavailablePage],
  template: `
    @if (loading()) {
      <app-loading-state />
    } @else if (logbook()) {
      <app-logbook-host />
    } @else {
      <app-unavailable-page
        [heading]="tab()?.label ?? ('tabs.plugin' | t)"
        [problem]="tab() ? undefined : ('pluginTabs.unavailableTitle' | t)"
        [description]="tab() ? undefined : reason()"
      >
        <a appButton data-app-route data-panel-action kind="tertiary" [href]="pluginsHref">{{
          "tabs.plugins" | t
        }}</a>
      </app-unavailable-page>
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginPage {
  readonly routeId = input.required<string>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = inject(GatewayService);
  private readonly route = inject(ROUTE_PAGE);
  private readonly plugins = storeSignal(this.context.plugins, () => this.context.plugins);
  private readonly pluginId = computed(() => {
    const { search, pathname } = this.route.location();
    return pluginTabRefFromSearch(search, pathname, this.context.basePath).pluginId;
  });

  protected readonly pluginsHref = pathForRoute("plugins", this.context.basePath);
  /** Undefined when the gateway offers no such tab. */
  protected readonly tab = computed(() =>
    pluginTabForLocation(
      this.gateway.hello()?.controlUiTabs,
      this.route.location(),
      this.context.basePath,
    ),
  );
  /** The app draws this one itself. */
  protected readonly logbook = computed(() => isLogbookTab(this.tab()));
  /** It is not known yet if there is one. */
  protected readonly loading = computed(
    () => !this.tab() && (!this.gateway.connected() || this.plugins().isLoading(this.pluginId())),
  );
  protected readonly reason = computed(
    () =>
      this.plugins().errors.find(({ pluginId }) => pluginId === this.pluginId())?.message ??
      t("pluginTabs.unavailableSubtitle"),
  );
}
