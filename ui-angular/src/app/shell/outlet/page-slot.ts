import {
  computed,
  reflectComponentType,
  signal,
  untracked,
  type ComponentRef,
  type EnvironmentInjector,
  type Type,
  type WritableSignal,
} from "@angular/core";
import type { ActivatedRoute } from "@angular/router";
import type { RouteLocation } from "@openclaw/uirouter";
import { combineLatest, of, switchMap, type Subscription } from "rxjs";
import {
  routePagePolicy,
  type RoutePage,
  type RoutePagePolicy,
  type RoutePageSource,
  type RoutePageStatus,
} from "./route-page";

const READY: RoutePageStatus = { kind: "ready" };

/** One mounted page. It outlives its route when the outlet hides it instead of destroying it. */
export class PageSlot implements RoutePage {
  readonly routeId: WritableSignal<string>;
  readonly location: WritableSignal<RouteLocation>;
  readonly #presented = signal(false);
  readonly presented = this.#presented.asReadonly();
  readonly #source = signal<RoutePageSource | undefined>(undefined);
  readonly source = this.#source.asReadonly();
  readonly status = computed(() => this.#source()?.status() ?? READY);
  readonly renderError = signal<{ readonly error: unknown } | null>(null);
  /** See OutletPage.continues. */
  readonly continues = signal(false);
  readonly policy = computed<RoutePagePolicy>(() => routePagePolicy(this.routeId()));
  #ref: ComponentRef<unknown> | null = null;
  #inputs: Subscription | undefined;

  constructor(
    readonly component: Type<unknown>,
    public route: ActivatedRoute,
    readonly environmentInjector: EnvironmentInjector,
    routeId: string,
    location: RouteLocation,
  ) {
    this.routeId = signal(routeId);
    this.location = signal(location);
  }

  get mounted(): boolean {
    return this.#ref !== null;
  }

  get instance(): object | null {
    const instance: unknown = this.#ref?.instance;
    return typeof instance === "object" ? instance : null;
  }

  get element(): HTMLElement | null {
    const element: unknown = this.#ref?.location.nativeElement;
    return element instanceof HTMLElement ? element : null;
  }

  connect(source: RoutePageSource): void {
    if (untracked(this.#source)) {
      throw new Error("A page connects to the outlet once.");
    }
    untracked(() => this.#source.set(source));
  }

  mount(ref: ComponentRef<unknown>): void {
    this.#ref = ref;
    this.bind(this.route);
  }

  /** Feeds the inputs from the route, as `withComponentInputBinding()` does for RouterOutlet. */
  bind(route: ActivatedRoute): void {
    this.unbind();
    this.route = route;
    const ref = this.#ref;
    if (!ref) {
      return;
    }
    const names = reflectComponentType(this.component)?.inputs ?? [];
    this.#inputs = combineLatest([route.queryParams, route.params, route.data])
      .pipe(
        switchMap(([queryParams, params, data], index) => {
          const values: Record<string, unknown> = { ...queryParams, ...params, ...data };
          // The router changes the three one after another.
          return index === 0 ? of(values) : Promise.resolve(values);
        }),
      )
      .subscribe((values) => {
        for (const { templateName } of names) {
          ref.setInput(templateName, values[templateName]);
        }
      });
  }

  unbind(): void {
    this.#inputs?.unsubscribe();
    this.#inputs = undefined;
  }

  present(presented: boolean): void {
    untracked(() => this.#presented.set(presented));
    const { element } = this;
    if (element) {
      // The outlet has a style for it. The inline display belongs to the page.
      element.toggleAttribute("hidden", !presented);
      element.toggleAttribute("inert", !presented);
      if (presented) {
        element.removeAttribute("aria-hidden");
      } else {
        element.setAttribute("aria-hidden", "true");
      }
    }
  }

  destroy(): void {
    this.unbind();
    const ref = this.#ref;
    this.#ref = null;
    ref?.destroy();
  }
}
