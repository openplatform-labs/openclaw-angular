import { Location } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
  ViewContainerRef,
  ViewEncapsulation,
  type ComponentRef,
  type EnvironmentInjector,
  type OnInit,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  ActivatedRoute,
  ChildrenOutletContexts,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  PRIMARY_OUTLET,
  Router,
  type NavigationBehaviorOptions,
  type RouterOutletContract,
} from "@angular/router";
import type { RouteLocation } from "@openclaw/uirouter";
import { isRouteId } from "@ui/app-route-paths.ts";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { subscribeBrowserAuthRestored } from "@ui/app/browser-http.ts";
import type { ControlUiReadinessOutlet } from "@ui/app/control-ui-readiness.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { RouteElements, type RouteElementEvent } from "@ui/app/route-elements.ts";
import {
  reloadControlUiDocument,
  retryStaleChunkReloadWhenReachable,
  scheduleStaleChunkReload,
} from "@ui/app/stale-chunk-reload.ts";
import { findMcpAppUnmountTargets } from "@ui/components/mcp-app-unmount.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { APPLICATION_ROUTER } from "../../core/routing/application-router";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { formatLocation, stripBasePath } from "../../core/routing/route-location";
import { storeSignal } from "../../core/state/store-signal";
import { focusMainRegion } from "./main-focus";
import { NotFoundRecovery, type NotFoundHandler } from "./not-found-recovery";
import {
  selectOutletPresentation,
  type OutletPresentation,
  type RouteOutletError,
  type RouteOutletView,
} from "./outlet-view";
import { PageSlot } from "./page-slot";
import { ROUTE_PAGE, routePageContents, routePagePolicy } from "./route-page";
import { StartupRetry } from "./startup-retry";

type McpAppTargets = ReturnType<typeof findMcpAppUnmountTargets>;
/** A page whose MCP apps are being shut down. */
type LeavingPage = {
  readonly slot: PageSlot;
  /** It stays on screen until they are. */
  readonly visible: boolean;
  /** The router may still come back to it. */
  readonly reusable: boolean;
};
type OpenFailure = {
  readonly error: unknown;
  readonly url: string;
  readonly extras: NavigationBehaviorOptions;
};

/**
 * Mounts the activated page and decides what its area shows. It replaces `<router-outlet />` for
 * the pages of the shell; `view` names the state to draw, and content projected into the element
 * appears after the pages.
 *
 * - Chat and Dashboard share one page. It stays mounted, hidden, after it is left.
 * - The page before Chat stays on screen until the session is there, when it is New session.
 * - A page with MCP apps is destroyed only after they shut down.
 *
 * ui/src talks to the element itself, see ControlUiReadinessOutlet.
 */
@Component({
  selector: "openclaw-router-outlet",
  exportAs: "routeOutlet",
  template: `<ng-container #pages /><ng-content />`,
  // Many pages set their own display, which would win over the attribute.
  styles: `
    openclaw-router-outlet > [hidden] {
      display: none !important;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    "[attr.inert]": "reloadRequired() ? '' : null",
    "[attr.aria-disabled]": "reloadRequired() ? 'true' : null",
  },
})
export class RouteOutlet implements RouterOutletContract, OnInit {
  /** Opens something better than an unknown address. */
  readonly notFoundRecovery = input<NotFoundHandler>();
  /** Gets focus after a navigation. Defaults to the surrounding `<main>`. */
  readonly mainRegion = input<HTMLElement>();

  readonly #router = inject(Router);
  readonly #applicationRouter = inject(APPLICATION_ROUTER);
  readonly #gateway = inject(GatewayService);
  readonly #basePath = inject(CONTROL_UI_BASE_PATH);
  readonly #browserLocation = inject(Location);
  readonly #contexts = inject(ChildrenOutletContexts);
  readonly #injector = inject(Injector);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly pages = viewChild.required("pages", { read: ViewContainerRef });
  readonly #elements = new RouteElements();

  readonly #routerState = storeSignal(
    this.#applicationRouter,
    () => this.#applicationRouter.getState(),
    { equal: Object.is },
  );
  readonly #scope = storeSignal(
    this.#gateway.store,
    () => gatewayPresentationScope(this.#gateway.store),
    { equal: Object.is },
  );
  protected readonly reloadRequired = computed(() => this.#gateway.phase() === "reload-required");

  readonly #current = signal<PageSlot | null>(null);
  readonly #previous = signal<PageSlot | null>(null);
  readonly #leaving = signal<readonly LeavingPage[]>([]);
  readonly #failure = signal<OpenFailure | null>(null);
  #parked: PageSlot | null = null;
  /** Left by the router, which activates the next route in the same task. */
  #outgoing: PageSlot | null = null;
  #destroyed = false;
  readonly #waiting = new Set<() => void>();

  readonly #startupRetry = new StartupRetry(() => this.#loadPageAgain());
  readonly #notFound = new NotFoundRecovery();
  /** The navigation under way enters the browser history. */
  #writesHistory = false;
  #settledPathname: string | undefined;
  #focusRequested = false;

  readonly #presentation = computed<OutletPresentation>(() => {
    const page = this.#current();
    const leaving = this.#leaving();
    const blocksPage = ({ slot }: LeavingPage) =>
      slot === page || (page?.policy().retain && slot.policy().key === page.policy().key);
    return selectOutletPresentation({
      failure: this.#failure(),
      page: page && {
        routeId: page.routeId(),
        policy: page.policy(),
        status: page.status(),
        renderError: page.renderError(),
        continues: page.continues(),
      },
      openingRouteId: this.#routerState().pendingMatches[0]?.routeId ?? null,
      previousKept: this.#previous() !== null,
      leaving: leaving.some(({ visible }) => visible)
        ? "visible"
        : leaving.some(blocksPage)
          ? "hidden"
          : null,
      startupRetry: this.#startupRetry.active(),
      connected: this.#gateway.connected(),
      pathname: page?.location().pathname ?? "",
      basePath: this.#basePath,
    });
  });
  #committed: OutletPresentation | undefined;

  readonly view = computed(() => this.#presentation().view, { equal: sameView });
  readonly #error = computed(() => shownError(this.view()));
  readonly #reloading = signal(false);
  /** retry() waits for the gateway before it reloads the document. */
  readonly reloading = this.#reloading.asReadonly();

  /** False while a page opens, loads for the first time or shuts down. */
  readonly settled = computed(() => {
    const { status, pendingMatches } = this.#routerState();
    return (
      status !== "idle" &&
      status !== "loading" &&
      pendingMatches.length === 0 &&
      (this.#failure() !== null ||
        (this.#leaving().length === 0 &&
          !this.#startupRetry.active() &&
          this.#current()?.status().kind !== "pending"))
    );
  });

  /** The host element with the members ui/src expects of a route outlet. */
  readonly element = this.#readinessElement();

  constructor() {
    this.#router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.#writesHistory = !this.#router.currentNavigation()?.extras.skipLocationChange;
      } else if (event instanceof NavigationEnd) {
        this.#failure.set(null);
        this.#followRoute();
        this.#requestFocus();
        this.#commit();
      } else if (event instanceof NavigationSkipped) {
        // The page behind the failure was opened again.
        this.#failure.set(null);
      } else if (event instanceof NavigationError) {
        const { replaceUrl, skipLocationChange, state, info } =
          this.#router.currentNavigation()?.extras ?? {};
        this.#failure.set({
          error: event.error,
          url: event.url,
          extras: { replaceUrl, skipLocationChange, state, info },
        });
        this.#commit();
      }
    });

    effect(() => {
      this.#presentation();
      // Focus waits for this.
      this.settled();
      this.#commit();
    });
    let scope = untracked(this.#scope);
    effect(() => {
      const next = this.#scope();
      if (next !== scope) {
        scope = next;
        untracked(() => this.#retireSessions());
      }
    });
    effect(() => {
      const page = this.#current();
      this.#startupRetry.update(page?.location(), page?.status(), this.#gateway.connected());
    });
    effect(() => {
      this.#notFound.update({
        notFound:
          this.#failure() === null &&
          (this.#routerState().status === "notFound" ||
            this.#current()?.status().kind === "not-found"),
        ready: this.#gateway.connected(),
        handler: () => untracked(this.notFoundRecovery),
      });
    });
    effect((onCleanup) => {
      const page = this.#current();
      const reload = page?.source()?.reload;
      const routeId = page?.routeId();
      if (reload && routeId && isRouteId(routeId)) {
        onCleanup(this.#applicationRouter.onRevalidate(routeId, reload));
      }
    });
    effect(() => {
      if (this.#error() || this.view().kind === "not-found") {
        finishBootFrame();
      }
    });
    const staleError = computed(() => {
      const error = this.#error();
      return error?.stale ? error.error : null;
    });
    effect((onCleanup) => {
      if (staleError()) {
        void scheduleStaleChunkReload({ reload: () => this.#reloadDocument() });
        onCleanup(subscribeBrowserAuthRestored(() => this.#loadAgain()));
      }
    });
    const stopElements = listen(this.#host, "openclaw-route-element", (event) =>
      // SAFETY: registerRouteElement() alone dispatches this event.
      this.#elements.register(event as RouteElementEvent),
    );
    inject(DestroyRef).onDestroy(() => {
      stopElements();
      this.#dispose();
    });
  }

  /** The error's button: reloads the document for a stale build, and loads the page again else. */
  async retry(): Promise<void> {
    const error = untracked(this.#error);
    if (!error || untracked(this.#reloading)) {
      return;
    }
    if (!error.stale) {
      this.#loadAgain();
      return;
    }
    this.#reloading.set(true);
    const reloading = await retryStaleChunkReloadWhenReachable({
      canReload: () => !this.#destroyed && untracked(this.#error)?.error === error.error,
      reload: () => this.#reloadDocument(),
    });
    if (!reloading) {
      this.#reloading.set(false);
    }
  }

  // RouterOutletContract

  readonly supportsBindingToComponentInputs = true;

  get isActivated(): boolean {
    return untracked(this.#current) !== null;
  }

  get component(): object | null {
    return untracked(this.#current)?.instance ?? null;
  }

  get activatedRoute(): ActivatedRoute | null {
    return untracked(this.#current)?.route ?? null;
  }

  get activatedRouteData() {
    return this.activatedRoute?.snapshot.data ?? {};
  }

  ngOnInit(): void {
    this.#contexts.onChildOutletCreated(PRIMARY_OUTLET, this);
    const { matches, resolvedLocation } = this.#applicationRouter.getState();
    this.#settledPathname = resolvedLocation?.pathname;
    const [open] = matches;
    if (open?.status === "error") {
      // The first page failed before the code of the shell was here.
      const pathname = stripBasePath(open.location.pathname, this.#basePath);
      this.#failure.set({
        error: open.error,
        url: formatLocation({ ...open.location, pathname }),
        extras: { replaceUrl: true },
      });
    }
    const context = this.#contexts.getContext(PRIMARY_OUTLET);
    if (context?.route && !this.isActivated) {
      this.activateWith(context.route, context.injector);
    }
  }

  activateWith(route: ActivatedRoute, environmentInjector: EnvironmentInjector): void {
    if (this.isActivated) {
      throw new Error("Cannot activate an outlet that already shows a route.");
    }
    untracked(() => {
      const outgoing = this.#outgoing;
      this.#outgoing = null;
      const { location } = this.#applicationRouter.getState();
      let slot = this.#mountedPageFor(route, outgoing);
      if (slot) {
        slot.routeId.set(routeIdOf(route));
        slot.location.set(location);
        slot.bind(route);
      } else {
        slot = this.#mount(route, environmentInjector, location);
      }
      if (this.#parked === slot) {
        this.#parked = null;
      }
      this.#current.set(slot);
      if (outgoing && outgoing !== slot) {
        this.#leave(outgoing, slot);
      }
    });
    this.#commit();
  }

  deactivate(): void {
    const slot = untracked(this.#current);
    if (!slot) {
      return;
    }
    slot.unbind();
    this.#current.set(null);
    this.#outgoing = slot;
    queueMicrotask(() => {
      if (this.#outgoing === slot && !this.#destroyed) {
        this.#outgoing = null;
        this.#leave(slot, null);
        this.#commit();
      }
    });
  }

  detach(): ComponentRef<unknown> {
    throw new Error("This outlet keeps pages itself: RouteReuseStrategy must not detach them.");
  }

  attach(): void {
    throw new Error("This outlet keeps pages itself: RouteReuseStrategy must not attach them.");
  }

  // Pages

  #mountedPageFor(route: ActivatedRoute, outgoing: PageSlot | null): PageSlot | undefined {
    const { key, retain } = routePagePolicy(routeIdOf(route));
    const leaving = this.#leaving().filter(({ reusable }) => reusable);
    const known = [outgoing, this.#parked, ...leaving.map(({ slot }) => slot)];
    return known
      .filter((slot) => slot !== null)
      .find(
        (slot) =>
          retain &&
          slot.mounted &&
          slot.component === route.snapshot.component &&
          slot.policy().key === key,
      );
  }

  #mount(
    route: ActivatedRoute,
    environmentInjector: EnvironmentInjector,
    location: RouteLocation,
  ): PageSlot {
    const { component } = route.snapshot;
    if (!component) {
      throw new Error("The route has no component.");
    }
    const slot = new PageSlot(component, route, environmentInjector, routeIdOf(route), location);
    const pages = this.pages();
    const injector = Injector.create({
      parent: pages.injector,
      providers: [
        { provide: ROUTE_PAGE, useValue: slot },
        { provide: ActivatedRoute, useValue: route },
        {
          provide: ChildrenOutletContexts,
          useValue: this.#contexts.getOrCreateContext(PRIMARY_OUTLET).children,
        },
      ],
    });
    try {
      slot.mount(
        pages.createComponent(component, {
          index: pages.length,
          injector,
          environmentInjector,
          onError: (error) => this.#renderFailed(slot, error),
        }),
      );
      slot.present(false);
    } catch (error) {
      this.#renderFailed(slot, error);
    }
    return slot;
  }

  #renderFailed(slot: PageSlot, error: unknown): void {
    if (untracked(slot.renderError)) {
      return;
    }
    console.error("[openclaw] route render failed", error);
    untracked(() => slot.renderError.set({ error }));
    // Angular still walks the view that failed.
    queueMicrotask(() => slot.destroy());
  }

  /** Decides what becomes of a page the router left. */
  #leave(slot: PageSlot, next: PageSlot | null): void {
    const visible = untracked(slot.presented);
    const status = untracked(slot.status);
    if (untracked(slot.policy).retain && status.kind === "ready" && status.retain && slot.mounted) {
      const replaced = this.#parked;
      this.#parked = slot;
      if (replaced && replaced !== slot) {
        this.#retire(replaced, false);
      }
    } else if (
      visible &&
      next &&
      untracked(next.policy).keepsVisible === untracked(slot.routeId) &&
      untracked(next.status).kind === "pending"
    ) {
      this.#releasePrevious();
      this.#previous.set(slot);
    } else {
      this.#retire(slot, visible, true);
    }
  }

  #releasePrevious(): void {
    const previous = untracked(this.#previous);
    if (previous) {
      this.#previous.set(null);
      this.#retire(previous, false);
    }
  }

  /** Destroys a page, after its MCP apps shut down. */
  #retire(slot: PageSlot, visible: boolean, reusable = false): void {
    if (untracked(this.#leaving).some((leaving) => leaving.slot === slot)) {
      return;
    }
    const targets = slot.element ? findMcpAppUnmountTargets([slot.element]) : [];
    if (targets.length === 0) {
      slot.destroy();
      return;
    }
    void this.#shutDownApps({ slot, visible, reusable }, targets).then(() => {
      if (this.#keeps(slot)) {
        this.#followRoute(true);
        restartApps(targets);
      } else {
        slot.destroy();
      }
      this.#commit();
      this.#wake();
    });
  }

  #keeps(slot: PageSlot): boolean {
    return (
      slot === untracked(this.#current) ||
      slot === untracked(this.#previous) ||
      slot === this.#parked ||
      slot === this.#outgoing
    );
  }

  async #shutDownApps(leaving: LeavingPage, targets: McpAppTargets): Promise<void> {
    this.#leaving.update((pages) => [...pages, leaving]);
    await Promise.allSettled(targets.map(async (target) => target.teardown()));
    this.#leaving.update((pages) => pages.filter((page) => page !== leaving));
  }

  /** The router kept the page and only its address changed. */
  #followRoute(appsStopped = false): void {
    const slot = untracked(this.#current);
    if (!slot) {
      return;
    }
    const state = this.#applicationRouter.getState();
    // `location` is already the next address when another navigation has started.
    const location = state.resolvedLocation ?? state.location;
    const routeId = routeIdOf(slot.route);
    const [oldRouteId, oldLocation] = untracked(() => [slot.routeId(), slot.location()] as const);
    if (location === oldLocation && routeId === oldRouteId) {
      return;
    }
    const newContents =
      routePageContents(oldRouteId, oldLocation) !== routePageContents(routeId, location);
    if (newContents && !appsStopped && this.#stopsAppsFirst(slot)) {
      return;
    }
    slot.routeId.set(routeId);
    slot.location.set(location);
    if (untracked(slot.renderError)) {
      this.#remountCurrent();
    }
  }

  /** True when the page gets its new address later, once the apps of the old one shut down. */
  #stopsAppsFirst(slot: PageSlot): boolean {
    if (untracked(this.#leaving).some((leaving) => leaving.slot === slot)) {
      return true;
    }
    const targets = slot.element ? findMcpAppUnmountTargets([slot.element]) : [];
    if (targets.length === 0) {
      return false;
    }
    void this.#shutDownApps({ slot, visible: true, reusable: true }, targets).then(() => {
      if (untracked(this.#current) === slot) {
        this.#followRoute(true);
        restartApps(targets);
      } else if (!this.#keeps(slot)) {
        slot.destroy();
      }
      this.#commit();
      this.#wake();
    });
    return true;
  }

  /** A change of search or hash alone, and an address that is not in the history, move no focus. */
  #requestFocus(): void {
    const pathname = this.#applicationRouter.getState().location.pathname;
    if (
      this.#writesHistory &&
      this.#settledPathname !== undefined &&
      this.#settledPathname !== pathname
    ) {
      this.#focusRequested = true;
    }
    this.#settledPathname = pathname;
  }

  /** Another account or gateway: nothing of the previous one may come back. */
  #retireSessions(): void {
    const parked = this.#parked;
    this.#parked = null;
    if (parked) {
      this.#retire(parked, false);
    }
    this.#releasePrevious();
    if (untracked(() => this.#current()?.policy().retain)) {
      this.#remountCurrent();
    }
    this.#commit();
  }

  #remountCurrent(): void {
    const slot = untracked(this.#current);
    if (!slot) {
      return;
    }
    const visible = untracked(() => !slot.policy().retain && slot.presented());
    slot.unbind();
    this.#current.set(this.#mount(slot.route, slot.environmentInjector, untracked(slot.location)));
    this.#retire(slot, visible);
  }

  #loadAgain(): void {
    const failure = untracked(this.#failure);
    if (failure) {
      // The next NavigationError or NavigationEnd replaces the failure.
      this.#router.navigateByUrl(failure.url, failure.extras).catch(() => undefined);
    } else {
      this.#loadPageAgain();
    }
  }

  #loadPageAgain(): void {
    const slot = untracked(this.#current);
    const reload = slot && untracked(slot.source)?.reload;
    if (reload && !untracked(slot.renderError)) {
      // The status of the page carries a failure.
      void (async () => reload())().catch(() => undefined);
    } else {
      this.#remountCurrent();
      this.#commit();
    }
  }

  /** The router did not enter the address that failed, so the reload has to name it. */
  #reloadDocument(): void {
    const failure = untracked(this.#failure);
    if (failure && !failure.extras.skipLocationChange) {
      reloadControlUiDocument(
        new URL(this.#browserLocation.prepareExternalUrl(failure.url), window.location.href),
      );
    } else {
      reloadControlUiDocument();
    }
  }

  // Presentation

  #commit(): void {
    if (this.#destroyed) {
      return;
    }
    untracked(() => {
      const presentation = this.#presentation();
      const { shown } = presentation;
      const page = this.#current();
      const previous = this.#previous();
      this.#committed = presentation;
      if (page) {
        const status = page.status();
        page.present(shown === "page" || (shown === "leaving" && this.#showsLeaving(page)));
        page.continues.set(
          status.kind === "ready"
            ? shown === "page" && status.retain === true
            : shown === "page" && page.continues(),
        );
      }
      if (previous) {
        previous.present(shown === "previous");
        if (shown !== "previous" && shown !== "leaving") {
          this.#releasePrevious();
        }
      }
      this.#parked?.present(false);
      this.#parked?.continues.set(false);
      for (const { slot, visible } of this.#leaving()) {
        if (slot !== page) {
          slot.present(shown === "leaving" && visible);
        }
      }
      if (this.#focusRequested && (shown === "page" || shown === null) && this.settled()) {
        this.#focusRequested = false;
        afterNextRender(() => focusMainRegion(this.#mainRegion()), { injector: this.#injector });
      }
    });
  }

  #showsLeaving(page: PageSlot): boolean {
    return this.#leaving().some(({ slot, visible }) => visible && slot === page);
  }

  #mainRegion(): HTMLElement | null {
    return untracked(this.mainRegion) ?? this.#host.closest("main");
  }

  // Readiness

  #isSettled(): boolean {
    return (
      !this.#destroyed &&
      this.#host.isConnected &&
      untracked(() => this.#presentation() === this.#committed && this.settled())
    );
  }

  /** Resolves once the state is on screen: true when that state is final, false when it loads. */
  async #settle(): Promise<boolean> {
    for (;;) {
      await Promise.resolve();
      if (this.#destroyed || !this.#host.isConnected) {
        return false;
      }
      if (untracked(this.#leaving).length > 0) {
        await new Promise<void>((resolve) => this.#waiting.add(resolve));
        continue;
      }
      this.#commit();
      await this.#rendered();
      if (this.#destroyed || !this.#host.isConnected) {
        return false;
      }
      if (untracked(this.#presentation) === this.#committed) {
        return this.#isSettled();
      }
    }
  }

  #rendered(): Promise<void> {
    return new Promise((resolve) => {
      this.#waiting.add(resolve);
      afterNextRender(
        () => {
          this.#waiting.delete(resolve);
          resolve();
        },
        { injector: this.#injector },
      );
    });
  }

  #wake(): void {
    const waiting = [...this.#waiting];
    this.#waiting.clear();
    for (const resolve of waiting) {
      resolve();
    }
  }

  #readinessElement(): ControlUiReadinessOutlet {
    // SAFETY: the definitions are the members of ControlUiReadinessOutlet.
    return Object.defineProperties(this.#host, {
      presentationSettled: { configurable: true, get: () => this.#isSettled() },
      settlePresentation: { configurable: true, value: () => this.#settle() },
      renderedElement: {
        configurable: true,
        value: (tagName: string) => this.#elements.renderedElement(tagName),
      },
      renderedElements: {
        configurable: true,
        value: (tagName: string) => this.#elements.renderedElements(tagName),
      },
    }) as ControlUiReadinessOutlet;
  }

  #dispose(): void {
    this.#destroyed = true;
    if (this.#contexts.getContext(PRIMARY_OUTLET)?.outlet === this) {
      this.#contexts.onChildOutletDestroyed(PRIMARY_OUTLET);
    }
    this.#startupRetry.stop();
    this.#notFound.stop();
    for (const slot of [
      untracked(this.#current),
      untracked(this.#previous),
      this.#parked,
      this.#outgoing,
      ...untracked(this.#leaving).map((leaving) => leaving.slot),
    ]) {
      slot?.unbind();
    }
    this.#wake();
  }
}

function routeIdOf(route: ActivatedRoute): string {
  const routeId: unknown = route.snapshot.data["routeId"];
  return typeof routeId === "string" ? routeId : "";
}

function shownError(view: RouteOutletView): RouteOutletError | null {
  return view.kind === "error" || view.kind === "page" ? view.error : null;
}

function sameView(previous: RouteOutletView, next: RouteOutletView): boolean {
  if (previous.kind === "loading" && next.kind === "loading") {
    return previous.composer === next.composer;
  }
  if (previous.kind === "not-found" && next.kind === "not-found") {
    return previous.chatHref === next.chatHref;
  }
  const [before, after] = [shownError(previous), shownError(next)];
  return (
    previous.kind === next.kind &&
    before?.error === after?.error &&
    before?.stale === after?.stale &&
    before?.hideDetail === after?.hideDetail
  );
}

function restartApps(targets: McpAppTargets): void {
  queueMicrotask(() => {
    for (const target of targets) {
      if (target.isConnected) {
        target.restartAfterTeardown();
      }
    }
  });
}
