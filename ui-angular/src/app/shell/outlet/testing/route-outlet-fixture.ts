import { APP_BASE_HREF } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
  type Type,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlSerializer, type Route } from "@angular/router";
import type { RouteLocation } from "@openclaw/uirouter";
import { routeIdFromPath, type RouteId } from "@ui/app-route-paths.ts";
import { registerMcpAppUnmountTarget } from "@ui/components/mcp-app-unmount.ts";
import { expect, onTestFinished, vi } from "vitest";
import { createGatewayFixture } from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { APPLICATION_ROUTER } from "../../../core/routing/application-router";
import { CONTROL_UI_BASE_PATH } from "../../../core/routing/base-path";
import { RawUrlSerializer } from "../../../core/routing/raw-url-serializer";
import type { NotFoundHandler } from "../not-found-recovery";
import { RouteOutlet } from "../route-outlet.component";
import { ROUTE_PAGE, type RoutePageStatus } from "../route-page";

/** Test support only. Pages that report what the test tells them to. */
export class PageControl {
  readonly mounted: ControlledPage[] = [];
  /** Status by pathname. An address without one is pending. */
  readonly statuses = signal<Readonly<Record<string, RoutePageStatus>>>({});
  readonly reload = vi.fn<() => unknown>();
  withReload = true;

  set(pathname: string, status: RoutePageStatus | null): void {
    this.statuses.update(({ [pathname]: _, ...others }) =>
      status ? { ...others, [pathname]: status } : others,
    );
  }

  get last(): ControlledPage {
    const page = this.mounted.at(-1);
    if (!page) {
      throw new Error("No page was mounted.");
    }
    return page;
  }
}

/** Test support only. Stands for the chat page and every other page that connects to the outlet. */
@Component({
  selector: "test-controlled-page",
  template: `<textarea></textarea><span>{{ page.location().pathname }}</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ControlledPage {
  readonly routeId = input.required<string>();
  readonly search = input<string>();
  readonly page = inject(ROUTE_PAGE);
  readonly #control = inject(PageControl);

  constructor() {
    this.#control.mounted.push(this);
    const pending: RoutePageStatus = { kind: "pending" };
    this.page.connect({
      status: computed(() => this.#control.statuses()[this.page.location().pathname] ?? pending),
      ...(this.#control.withReload ? { reload: () => this.#control.reload() } : {}),
    });
  }
}

@Component({
  selector: "test-plain-page",
  template: `<p>{{ routeId() }}</p>
    <input />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlainPage {
  readonly routeId = input.required<string>();
}

@Component({
  imports: [RouteOutlet],
  template: `
    <main tabindex="-1">
      <openclaw-router-outlet [notFoundRecovery]="recover()">
        <i>{{ view()?.kind }}</i>
      </openclaw-router-outlet>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly recover = signal<NotFoundHandler | undefined>(undefined);
  readonly outlet = viewChild.required(RouteOutlet);
  readonly view = computed(() => this.outlet().view());
}

export const ready = (retain = false): RoutePageStatus => ({ kind: "ready", retain });

export function setupRouteOutlet(
  options: {
    basePath?: string;
    recover?: NotFoundHandler;
    phase?: "connected" | "reconnecting";
  } = {},
) {
  const { basePath = "/ui" } = options;
  const gateway = createGatewayFixture({ phase: options.phase ?? "connected" });
  const pages = new Map<string, () => Promise<Type<unknown>>>();
  const route = (routeId: RouteId | "not-found", component: Type<unknown>): Route => ({
    matcher: (segments) =>
      routeId === "not-found" ||
      routeIdFromPath(`/${segments.map(({ path }) => path).join("/")}`) === routeId
        ? { consumed: segments }
        : null,
    loadComponent: () => (pages.get(routeId) ?? (() => Promise.resolve(component)))(),
    data: { routeId },
    runGuardsAndResolvers: "always",
  });
  TestBed.configureTestingModule({
    providers: [
      PageControl,
      { provide: APPLICATION_GATEWAY, useValue: gateway.gateway },
      provideRouter([
        route("chat", ControlledPage),
        route("dashboard", ControlledPage),
        route("workboard", ControlledPage),
        route("usage", ControlledPage),
        route("new-session", PlainPage),
        route("cron", PlainPage),
        route("sessions", PlainPage),
        route("not-found", PlainPage),
      ]),
      provideLocationMocks(),
      { provide: UrlSerializer, useClass: RawUrlSerializer },
      { provide: APP_BASE_HREF, useValue: `${basePath}/` },
      { provide: CONTROL_UI_BASE_PATH, useValue: basePath },
    ],
  });
  const router = TestBed.inject(APPLICATION_ROUTER);
  const control = TestBed.inject(PageControl);

  const mount = () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.recover.set(options.recover);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    const outlet = fixture.componentInstance.outlet();
    return { fixture, host: fixture.componentInstance, outlet, element: outlet.element };
  };
  const shown = mount();
  const { fixture, outlet, element } = shown;
  const settle = async () => {
    await fixture.whenStable();
    await outlet.element.settlePresentation();
  };

  const pageElements = () =>
    [...element.children].filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && child.localName.startsWith("test-"),
    );

  return {
    ...shown,
    mount,
    gateway,
    router,
    angular: TestBed.inject(Router),
    pages,
    control,
    settle,
    async open(routeId: RouteId, target?: Partial<RouteLocation>) {
      await router.open(routeId, target);
      await settle();
    },
    pageElements,
    /** For each mounted page, whether it is on screen. */
    presented: () => pageElements().map(isPresented),
    onScreen(): HTMLElement | undefined {
      const [page, ...others] = pageElements().filter(isPresented);
      expect(others).toHaveLength(0);
      return page;
    },
  };
}

const isPresented = (page: Element) => !page.hasAttribute("inert");

/** Test support only. Puts an MCP app into a page element. */
export function addMcpApp(page: Element) {
  const finished = Promise.withResolvers<void>();
  const target = Object.assign(document.createElement("mcp-app-view"), {
    teardown: vi.fn(() => finished.promise),
    restartAfterTeardown: vi.fn(),
  });
  page.append(target);
  onTestFinished(registerMcpAppUnmountTarget(target));
  return { target, finish: () => finished.resolve() };
}
