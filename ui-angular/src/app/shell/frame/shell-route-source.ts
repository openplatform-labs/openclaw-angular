import { isSessionRouteId, sameRouteLocation } from "@ui/app-route-paths.ts";
import { selectShellRouteState, type ShellRouteState } from "@ui/app/app-host-route-state.ts";
import type { ForegroundChat } from "../../core/bootstrap/foreground-chat";
import type {
  ApplicationRouter,
  ApplicationRouterState,
} from "../../core/routing/application-router";

type Source = { subscribe(listener: () => void): () => unknown };
type RouteMatch = ApplicationRouterState["matches"][number];

/**
 * The page on screen as the shell sees it. For ui/src, Chat and Dashboard are open once their
 * session is known. The Angular Router opens them before that, so until the page reports its
 * session the page before counts as the open one, and Chat as still opening.
 */
export function createShellRouteSource(
  router: Pick<ApplicationRouter, "getState"> & Source,
  chat: Pick<ForegroundChat, "report"> & Source,
) {
  let settled: RouteMatch | undefined;

  const readState = (): ApplicationRouterState => {
    const state = router.getState();
    const [match] = state.matches;
    if (!match || !isSessionRouteId(match.routeId)) {
      settled = match;
      return state;
    }
    const { report } = chat;
    if (report && sameRouteLocation(report.location, match.location)) {
      settled = report.data ? { ...match, data: report.data } : { ...match, status: "error" };
      return { ...state, matches: [settled] };
    }
    return {
      ...state,
      matches: settled ? [settled] : [],
      pendingMatches: state.pendingMatches[0]
        ? state.pendingMatches
        : // The code of the page is loaded, which ui/src reads from the module.
          [{ ...match, status: "pending", module: true }],
    };
  };

  return {
    read: (): ShellRouteState => selectShellRouteState(readState()),
    subscribe(listener: () => void): () => void {
      const stops = [router.subscribe(listener), chat.subscribe(listener)];
      return () => {
        for (const stop of stops) {
          stop();
        }
      };
    },
  };
}

export type ShellRouteSource = ReturnType<typeof createShellRouteSource>;
