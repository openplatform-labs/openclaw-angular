import { computed, effect, ElementRef, inject, Injectable, untracked } from "@angular/core";
import { resolveCronRouteData } from "@ui/pages/cron/route-model.ts";
import {
  rememberSectionLocation,
  sectionLocation,
} from "../../../core/navigation/section-navigation";
import { NavigationService } from "../../../core/routing/navigation.service";
import { injectCronContext } from "./cron-context";
import { createCronPage } from "./cron-page-state";
import { buildCronPageView } from "./cron-view";

/**
 * Provide it on the automations page component, whose host element it uses. It follows the URL
 * of the "cron" route, loads the data and keeps it current until the component is destroyed.
 */
@Injectable()
export class CronPageStore {
  readonly #context = injectCronContext();
  readonly #navigation = inject(NavigationService);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #page = createCronPage(
    () => this.#context,
    () => this.#host,
  );

  readonly view = computed(() => ({
    ...buildCronPageView(this.#page),
    onClosePanel: () => this.closePanel(),
  }));
  readonly actions = this.#page.actions;
  readonly gateway = this.#context.gateway;
  readonly agentSelection = this.#context.agentSelection;

  constructor() {
    const search = computed(() =>
      this.#page.revision() > 0 && this.#navigation.routeId() === "cron"
        ? this.#navigation.location().search
        : undefined,
    );
    effect(() => {
      const current = search();
      if (current !== undefined) {
        untracked(() => this.#openRoute(current));
      }
    });
  }

  /** Leaves the open automation, draft or activity list for the overview. */
  closePanel(): void {
    this.actions.onClosePanel();
    rememberSectionLocation(this.gateway, "automations", null);
    this.#context.replace("cron", { search: "" });
  }

  #openRoute(search: string): void {
    const page = this.#page;
    const route = resolveCronRouteData(search);
    const opened = sectionLocation(this.gateway, "automations");
    if (!search && opened) {
      this.#context.replace(opened.route, opened.options);
      return;
    }
    rememberSectionLocation(
      this.gateway,
      "automations",
      route.jobId
        ? { route: "cron", options: { search: `?job=${encodeURIComponent(route.jobId)}` } }
        : route.activity
          ? { route: "cron", options: { search: "?activity" } }
          : null,
    );
    page.setRouteSearch(search);
    if (route.create) {
      page.actions.onOpenCreate();
    } else if (
      (!search || route.activity || search === "?paused") &&
      (page.cron().cronEditingJob || page.cron().cronCreateOpen)
    ) {
      page.actions.onClosePanel();
    }
  }
}
