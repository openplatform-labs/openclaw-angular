import { signal, type Type } from "@angular/core";
import type { RouteId } from "@ui/app-route-paths.ts";
import type { ApplicationRouterState } from "../../../../core/routing/application-router";

/**
 * Substitute for ui/src/components/sidebar-context-state.ts. There a route module supplies the
 * sidebar of its page. An Angular route match has no module, so the open page registers one.
 */

export type SidebarContextSource = {
  /** What the view shows, or undefined while the page has loaded nothing. */
  data(): unknown;
  loaderPending(): boolean;
  /** Component that shows `data` in place of the session list. */
  readonly view: Type<unknown>;
};

export type ContextualSidebar = {
  key: RouteId;
  data: unknown;
  loaderPending: boolean;
  view: Type<unknown>;
};

const sources = new Map<RouteId, SidebarContextSource>();
const revision = signal(0);

/** The page of a route calls this while it is open. Its sidebar then replaces the session list. */
export function registerSidebarContext(routeId: RouteId, source: SidebarContextSource): () => void {
  sources.set(routeId, source);
  revision.update((value) => value + 1);
  return () => {
    if (sources.get(routeId) === source) {
      sources.delete(routeId);
      revision.update((value) => value + 1);
    }
  };
}

/** The match on screen: a page that is still loading leaves the previous one in place. */
export function renderedRouteMatch(
  state: Pick<ApplicationRouterState, "matches" | "pendingMatches">,
): ApplicationRouterState["matches"][number] | undefined {
  const active = state.matches[0];
  const pending = state.pendingMatches[0];
  const cold =
    pending?.status === "pending" && pending.module === undefined && pending.error === undefined;
  return cold && active ? active : (pending ?? active);
}

/** Tracks registrations and what a source reads, but not the router. */
export function selectSidebarContext(
  state: Pick<ApplicationRouterState, "matches" | "pendingMatches">,
): ContextualSidebar | undefined {
  revision();
  const match = renderedRouteMatch(state);
  const source = match && sources.get(match.routeId);
  return source &&
    match.error === undefined &&
    (match.status === "success" || match.status === "pending")
    ? {
        key: match.routeId,
        data: source.data(),
        loaderPending: source.loaderPending(),
        view: source.view,
      }
    : undefined;
}

export function equalSidebarContext(
  previous: ContextualSidebar | undefined,
  next: ContextualSidebar | undefined,
): boolean {
  return (
    previous?.key === next?.key &&
    previous?.data === next?.data &&
    previous?.loaderPending === next?.loaderPending &&
    previous?.view === next?.view
  );
}
