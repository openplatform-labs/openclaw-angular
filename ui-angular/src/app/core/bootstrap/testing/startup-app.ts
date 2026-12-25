import { BrowserPlatformLocation, PlatformLocation } from "@angular/common";
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  provideRouter,
  Router,
  UrlSerializer,
  withDisabledInitialNavigation,
  type Routes,
} from "@angular/router";
import { isControlUiFocusPath } from "@openclaw/session-url-contract";
import { APP_ROUTE_IDS, routeIdFromPath } from "@ui/app-route-paths.ts";
import { prepareApplicationStartup } from "@ui/app/bootstrap-connection.ts";
import { startEarlyApplicationGateway } from "@ui/app/early-gateway.ts";
import { onTestFinished, vi } from "vitest";
import { provideUiDialogs } from "../../dialogs/ui-dialogs";
import { canonicalRedirectGuard } from "../../routing/canonical-redirect.guard";
import { RawUrlSerializer } from "../../routing/raw-url-serializer";
import { provideApplicationContext } from "../../runtime/application-context.providers";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../runtime/application-runtime.token";
import {
  provideApplicationStartup,
  type ApplicationStartup,
} from "../../runtime/application-startup.token";
import { installGatewaySocket, type SocketHandlers } from "../../runtime/testing/gateway-socket";

@Component({ template: "" })
class PageStub {}

const routes: Routes = [
  {
    path: "",
    canActivateChild: [canonicalRedirectGuard],
    children: APP_ROUTE_IDS.map((routeId) => ({
      matcher: (segments) =>
        routeIdFromPath(`/${segments.map(({ path }) => path).join("/")}`) === routeId
          ? { consumed: segments }
          : null,
      loadComponent: async () => PageStub,
      data: { routeId },
    })),
  },
];

/** Test support only. */
export type StartupAppOptions = {
  handlers?: SocketHandlers;
  auth?: Parameters<typeof installGatewaySocket>[1];
  snapshot?: Parameters<typeof installGatewaySocket>[2];
  /** Runs once the storages exist and before anything reads them. */
  prepare?: () => void;
  /** Opens the connection before the application exists, as main.ts does. */
  early?: boolean;
};

/**
 * Test support only. The application runtime, context and router as app.config.ts composes them,
 * with empty pages, on the real address bar.
 */
export function startApp(url: string, options: StartupAppOptions = {}) {
  const home = window.location.href;
  window.history.replaceState(null, "", url);
  onTestFinished(() => {
    TestBed.resetTestingModule();
    window.history.replaceState(null, "", home);
    document.head.querySelectorAll("link").forEach((link) => link.remove());
  });
  const socket = installGatewaySocket(options.handlers, options.auth, options.snapshot);
  options.prepare?.();
  let startup: ApplicationStartup | undefined;
  if (options.early) {
    const initial = prepareApplicationStartup();
    startup = { initial, earlyGateway: startEarlyApplicationGateway(initial) };
    onTestFinished(() => startup?.earlyGateway?.transport.client.stop());
  }
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          {
            matcher: (segments) =>
              isControlUiFocusPath(`/${segments.map(({ path }) => path).join("/")}`)
                ? { consumed: segments }
                : null,
            component: PageStub,
            data: { routeId: "focus" },
          },
          ...routes,
        ],
        withDisabledInitialNavigation(),
      ),
      // TestBed replaces the address bar with a mock, which ui/src does not read.
      { provide: PlatformLocation, useClass: BrowserPlatformLocation },
      { provide: UrlSerializer, useClass: RawUrlSerializer },
      ...(startup ? [provideApplicationStartup(startup)] : []),
      provideUiDialogs(),
      provideApplicationContext(),
    ],
  });
  const runtime = TestBed.inject(APPLICATION_RUNTIME);
  const context = TestBed.inject(APPLICATION_CONTEXT);
  const owner = TestBed.inject(APPLICATION_CONTEXT_OWNER);
  const router = TestBed.inject(Router);
  return {
    socket,
    runtime,
    context,
    owner,
    router,
    /** What was open before the application, with `early`. */
    earlyGateway: startup?.earlyGateway,
    /** Connects, as the application does at the same time as it starts the context. */
    async connect() {
      await runtime.start();
      await vi.waitFor(() => {
        if (runtime.gateway.snapshot.phase !== "connected") {
          throw new Error(`Not connected: ${runtime.gateway.snapshot.phase}`);
        }
      });
    },
  };
}

export const address = () => `${window.location.pathname}${window.location.search}`;
