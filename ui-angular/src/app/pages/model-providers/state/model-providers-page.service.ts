import {
  computed,
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  inject,
  Injectable,
  runInInjectionContext,
  signal,
  untracked,
} from "@angular/core";
import type { RouteLocation } from "@openclaw/uirouter";
import { injectPageContext, watchPageRoute } from "../../agents/state/page-context";
import {
  createModelProvidersPageState,
  type ModelProvidersPageState,
} from "./model-providers-page-state";
import {
  loadModelProvidersRouteData,
  modelProvidersFirstRun,
  type ModelProvidersRouteData,
} from "./route";

type OpenPage = {
  firstRun: boolean;
  state: ModelProvidersPageState;
  injector: EnvironmentInjector;
  routeData?: ModelProvidersRouteData;
};

/** State of the model providers page. Provide it on the page component. */
@Injectable()
export class ModelProvidersPageService {
  readonly #context = injectPageContext();
  readonly #environment = inject(EnvironmentInjector);
  readonly #opened = signal<OpenPage | null>(null);
  readonly #routeError = signal<unknown>(null);
  #read: { search: string; abort: AbortController } | undefined;

  /** Null until the address was read. Replaced when the page enters or leaves first run. */
  readonly page = computed(() => this.#opened()?.state ?? null);
  readonly view = computed(() => this.page()?.view() ?? null, { equal: () => false });
  readonly routeError = this.#routeError.asReadonly();

  constructor() {
    watchPageRoute(this.#context, "model-providers", (location) => void this.#open(location));
    inject(DestroyRef).onDestroy(() => {
      this.#read?.abort.abort();
      this.#opened()?.injector.destroy();
    });
  }

  reloadRoute(): Promise<void> {
    this.#read?.abort.abort();
    this.#read = undefined;
    return this.#open(this.#context.router.getState().location);
  }

  async #open(location: RouteLocation): Promise<void> {
    if (this.#read?.search === location.search) {
      return;
    }
    this.#read?.abort.abort();
    const read = { search: location.search, abort: new AbortController() };
    this.#read = read;
    const page = this.#pageFor(modelProvidersFirstRun(location.search));
    page.state.setRoute(page.routeData, true);
    let loaded = page.routeData;
    try {
      const data = await loadModelProvidersRouteData(this.#context, {
        location,
        signal: read.abort.signal,
        shouldRun: () => this.#read === read,
      });
      if (this.#read !== read) {
        data.catalog?.controller.abort();
        return;
      }
      loaded = data;
      this.#routeError.set(null);
    } catch (error) {
      if (this.#read !== read) {
        return;
      }
      // The next visit to this address reads it again.
      this.#read = undefined;
      this.#routeError.set(error);
    }
    page.routeData = loaded;
    page.state.setRoute(loaded, false);
  }

  #pageFor(firstRun: boolean): OpenPage {
    const previous = untracked(this.#opened);
    if (previous?.firstRun === firstRun) {
      return previous;
    }
    const injector = createEnvironmentInjector([], this.#environment);
    const state = runInInjectionContext(injector, () =>
      createModelProvidersPageState(this.#context, { firstRun }),
    );
    const page: OpenPage = { firstRun, state, injector };
    this.#opened.set(page);
    previous?.injector.destroy();
    return page;
  }
}
