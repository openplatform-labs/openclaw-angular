import { computed, DestroyRef, ElementRef, inject, Injectable } from "@angular/core";
import type { RouteLocation } from "@openclaw/uirouter";
import { projectRuntimeConfig } from "@ui/lib/reactive/domain-capabilities.ts";
import { pluginsHubTabsShown, type PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { isPluginPromptLink } from "@ui/pages/plugins/route-data.ts";
import { isTemplatesAvailable } from "@ui/pages/templates/availability.ts";
import { injectPageContext, watchPageRoute } from "../../agents/state/page-context";
import { createPluginDetailView, type PluginDetailView } from "./plugin-detail-view";
import { createPluginsPage, type PluginsSurface } from "./plugins-page-state";
import { createPluginsView, type PluginsView } from "./plugins-view";
import { loadPluginsRouteData, pluginsRouteKey } from "./route";

/**
 * State of the plugin hub ("plugins") and of plugin settings ("plugin-settings"). Provide it on
 * the page component: it follows that component's address and handles Escape inside its element.
 */
@Injectable()
export class PluginsPageService {
  readonly #context = injectPageContext();
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #config = projectRuntimeConfig(this.#context.runtimeConfig);
  #read: { key: string; abort: AbortController } | undefined;

  /** Actions, and state for templates to read. All getters and functions are tracked. */
  readonly page = createPluginsPage({
    context: this.#context,
    element: () => this.#element.nativeElement,
  });
  readonly state = computed(() => this.page.read(), { equal: () => false });
  /** Lists, filters, forms and addresses, derived from `page`. */
  readonly view: PluginsView = createPluginsView(this.page);
  /** What the page of one plugin needs besides its data. */
  readonly detail: PluginDetailView = createPluginDetailView(this.page, this.view);
  /** A shared example is being opened in a chat: show progress instead of the page. */
  readonly openingPrompt = computed(() => {
    const { routeData, surface } = this.page;
    return (
      surface === "discovery" &&
      (!routeData || isPluginPromptLink(routeData.location, this.#context.basePath))
    );
  });
  /** Shown only inside the native apps, which have no plugin navigation of their own. */
  readonly hubTabs = computed<readonly PluginsHubTab[]>(() =>
    pluginsHubTabsShown()
      ? [
          "plugins",
          "skills",
          "skill-workshop",
          ...(isTemplatesAvailable(this.#config.read().state) === true
            ? (["templates"] as const)
            : []),
        ]
      : [],
  );

  constructor() {
    watchPageRoute(this.#context, "plugins", (location) => this.#open(location, "discovery"));
    watchPageRoute(this.#context, "plugin-settings", (location) =>
      this.#open(location, "settings"),
    );
    inject(DestroyRef).onDestroy(() => this.#read?.abort.abort());
  }

  #open(location: RouteLocation, surface: PluginsSurface): void {
    const key = pluginsRouteKey(location);
    if (this.#read?.key === key) {
      this.page.setRoute(undefined, surface);
      return;
    }
    this.#read?.abort.abort();
    const abort = new AbortController();
    this.#read = { key, abort };
    this.page.setRoute(loadPluginsRouteData(this.#context, location, abort.signal), surface);
  }
}
