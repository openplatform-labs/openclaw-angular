import { computed, DestroyRef, inject, Injectable, signal, untracked } from "@angular/core";
import { NavigationSkipped, Router } from "@angular/router";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ROUTE_PAGE } from "../../../shell/outlet/route-page";
import { createConfigEditor } from "../editor/config-editor";
import { createConfigPage, type ConfigPageRoute } from "./config-page-state";
import { createConfigPageView } from "./config-page-view";
import { configPageIdForRoute, configPageRouteData } from "./config-route";

/**
 * State of the settings pages that edit the gateway configuration. Provide it on the page
 * component, which stays while the user moves between these pages.
 */
@Injectable()
export class ConfigPageService {
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #page = inject(ROUTE_PAGE);
  readonly #reopened = signal(0);
  #scrollToTop: () => void = () => {};

  /** The outlet changes id and address together. */
  readonly route = computed((): ConfigPageRoute => {
    this.#reopened();
    const pageId = configPageIdForRoute(this.#page.routeId());
    if (!pageId) {
      throw new Error(`${this.#page.routeId()} is not a config page`);
    }
    const location = this.#page.location();
    return {
      pageId,
      routeData: untracked(() =>
        configPageRouteData(pageId, location, this.#context.settingsAgentSelection),
      ),
    };
  });
  readonly state = createConfigPage(this.#context, this.route);
  readonly view = createConfigPageView(this.#context, this.state, this.route);
  readonly editor = createConfigEditor(this.view.editor, () => this.#scrollToTop());

  constructor() {
    // A second click on a Memory link applies its agent again, although the address stays.
    const skipped = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationSkipped && this.#page.routeId() === "memory") {
        this.#reopened.update((count) => count + 1);
      }
    });
    inject(DestroyRef).onDestroy(() => skipped.unsubscribe());
  }

  /** The view tells what to scroll when the contents change. */
  onScrollToTop(scroll: () => void): void {
    this.#scrollToTop = scroll;
  }
}
