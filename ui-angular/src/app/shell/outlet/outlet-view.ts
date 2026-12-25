import { pathForRoute, pluginSlugCandidate } from "@ui/app-route-paths.ts";
import { isStaleChunkImportError } from "@ui/app/stale-chunk-reload.ts";
import { isAgentDatabaseInspectionPendingError } from "@ui/lib/gateway-availability.ts";
import type { RoutePagePolicy, RoutePageStatus } from "./route-page";

export type RouteOutletError = {
  readonly error: unknown;
  /** The code of the page belongs to another build or could not be fetched: offer a reload. */
  readonly stale: boolean;
  /** Rendering failed. The message means nothing to the user. */
  readonly hideDetail: boolean;
};

/** What the area of the page shows. The texts are `lazyView.*`, `agentStartup.*`, `routeNotFound.*`. */
export type RouteOutletView =
  | { readonly kind: "empty" }
  /** `composer`: Chat opens, so the placeholder has room for its composer. */
  | { readonly kind: "loading"; readonly composer: boolean }
  /** The gateway still prepares its agent databases. It is asked again by itself. */
  | { readonly kind: "startup" }
  /** The page on screen says that the address is unknown. `chatHref` is the way out it offers. */
  | { readonly kind: "not-found"; readonly chatHref: string }
  /** A page is on screen, with `error` beside it when its data did not load. */
  | { readonly kind: "page"; readonly error: RouteOutletError | null }
  | { readonly kind: "error"; readonly error: RouteOutletError };

export type OutletPage = {
  readonly routeId: string;
  readonly policy: RoutePagePolicy;
  readonly status: RoutePageStatus;
  /** Set when the page could not be created or rendered. */
  readonly renderError: { readonly error: unknown } | null;
  /** It showed a session until now, so it stays on screen while it loads the next one. */
  readonly continues: boolean;
};

export type OutletInputs = {
  /** The page to open could not be loaded. The router stays on the previous one. */
  readonly failure: { readonly error: unknown } | null;
  /** The activated page. */
  readonly page: OutletPage | null;
  /** Route id of a page that is opening while nothing is activated. */
  readonly openingRouteId: string | null;
  /** `keepsVisible` of the policy: the previous page is still there. */
  readonly previousKept: boolean;
  /** A page that shuts down its MCP apps is still on screen, or is the one the page replaces. */
  readonly leaving: "visible" | "hidden" | null;
  readonly startupRetry: boolean;
  readonly connected: boolean;
  readonly pathname: string;
  readonly basePath: string;
};

export type OutletPresentation = {
  /** Which page element is on screen. */
  readonly shown: "page" | "previous" | "leaving" | null;
  readonly view: RouteOutletView;
};

const PAGE: RouteOutletView = { kind: "page", error: null };

export function selectOutletPresentation(inputs: OutletInputs): OutletPresentation {
  const { failure, page } = inputs;
  if (failure) {
    return { shown: null, view: { kind: "error", error: describeError(failure.error) } };
  }
  if (inputs.leaving === "visible") {
    return { shown: "leaving", view: PAGE };
  }
  if (!page) {
    const { openingRouteId } = inputs;
    return {
      shown: null,
      view: openingRouteId ? loading(openingRouteId) : { kind: "empty" },
    };
  }
  if (page.routeId === "not-found") {
    return selectNotFound(inputs);
  }
  const { status, policy, renderError } = page;
  if (status.kind === "not-found" && !renderError) {
    return selectNotFound(inputs);
  }
  const error = status.kind === "error" ? { error: status.error } : null;
  if (inputs.startupRetry || (error && isAgentDatabaseInspectionPendingError(error.error))) {
    return { shown: null, view: { kind: "startup" } };
  }
  if (renderError && !error) {
    return {
      shown: null,
      view: { kind: "error", error: { ...describeError(renderError.error), hideDetail: true } },
    };
  }
  if (error) {
    const described = describeError(error.error);
    return policy.retain || renderError
      ? { shown: null, view: { kind: "error", error: described } }
      : { shown: "page", view: { kind: "page", error: described } };
  }
  if (inputs.leaving === "hidden") {
    return { shown: null, view: loading(page.routeId) };
  }
  if (policy.retain && status.kind === "pending" && !page.continues) {
    return inputs.previousKept
      ? { shown: "previous", view: PAGE }
      : { shown: null, view: loading(page.routeId) };
  }
  return { shown: "page", view: PAGE };
}

function selectNotFound({ connected, pathname, basePath }: OutletInputs): OutletPresentation {
  // Only the gateway knows the tabs of its plugins.
  return !connected && pluginSlugCandidate(pathname, basePath)
    ? { shown: null, view: { kind: "loading", composer: false } }
    : { shown: "page", view: { kind: "not-found", chatHref: pathForRoute("chat", basePath) } };
}

function loading(routeId: string): RouteOutletView {
  return { kind: "loading", composer: routeId === "chat" };
}

function describeError(error: unknown): RouteOutletError {
  return { error, stale: isStaleChunkImportError(error), hideDetail: false };
}
