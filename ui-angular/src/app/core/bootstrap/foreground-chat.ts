import type { RouteLocation } from "@openclaw/uirouter";
import { isSessionRouteId, sameRouteLocation } from "@ui/app-route-paths.ts";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import type { ChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import { resolveChatSnapshotKey } from "@ui/pages/chat/session-snapshot-key.ts";

export type ChatPageReport = {
  readonly location: RouteLocation;
  /** Null when the session could not be read. */
  readonly data: ChatRouteData | null;
};

/**
 * What the open chat page tells about itself. `location` is the address the answer is for, base
 * path included. Until the page answers for the current address, its session counts as loading.
 */
export type ForegroundChatPage = {
  resolved(location: RouteLocation, data: ChatRouteData): void;
  failed(location: RouteLocation): void;
  /** Call it when the page is destroyed. */
  close(): void;
};

export type ForegroundChat = ReturnType<typeof startForegroundChat>;

/**
 * Router matches carry no session here, so the chat page reports it. While the transcript that the
 * reader waits for loads, background reads are held back; a page that never opens holds nothing
 * back. The shell follows the reports through `report` and `subscribe`.
 */
export function startForegroundChat(
  context: Pick<
    ApplicationContext,
    "router" | "gateway" | "agents" | "agentSelection" | "connectionBootstrap" | "chatSubmissions"
  >,
  options: { opensSession: boolean },
) {
  const { router, gateway, agents, agentSelection, connectionBootstrap, chatSubmissions } = context;
  const openedAt = window.location.pathname;
  const listeners = new Set<() => void>();
  let page: { report: ChatPageReport | undefined } | undefined;
  connectionBootstrap.setForegroundRoute(options.opensSession ? undefined : null);

  const foregroundRoute = (): string | null | undefined => {
    const { matches, pendingMatches } = router.getState();
    const match = pendingMatches[0] ?? matches[0];
    if (!match || !isSessionRouteId(match.routeId) || chatSubmissions.creation) {
      return null;
    }
    const report =
      page?.report && sameRouteLocation(page.report.location, match.location)
        ? page.report
        : undefined;
    const session = report?.data?.kind === "session" ? report.data : null;
    if (session && chatSubmissions.creationFor(session.sessionKey)?.admitted === false) {
      return null;
    }
    if (match.status === "pending" || (page && !report)) {
      return undefined;
    }
    return session && !parseCatalogSessionKey(session.sessionKey)
      ? resolveChatSnapshotKey(
          {
            settings: gateway.connection,
            client: gateway.snapshot.client,
            agentsList: agents.state.agentsList,
            hello: gateway.snapshot.hello,
            assistantAgentId: agentSelection.state.selectedId,
          },
          { sessionKey: session.sessionKey, agentId: session.agentId },
        )
      : null;
  };
  const synchronize = () => {
    const { matches, pendingMatches, status } = router.getState();
    if (!matches[0] && !pendingMatches[0] && status === "idle") {
      return;
    }
    const route = foregroundRoute();
    connectionBootstrap.setForegroundRoute(route);
    if (route === null || window.location.pathname !== openedAt) {
      finishBootFrame();
    }
  };
  const publish = () => {
    synchronize();
    for (const listener of [...listeners]) {
      listener();
    }
  };
  const stops = [
    gateway.subscribe(synchronize),
    router.subscribe(synchronize),
    agentSelection.subscribe(synchronize),
    chatSubmissions.subscribeCreate(synchronize),
  ];

  return {
    /** Undefined while no chat page is open, or before its first answer. */
    get report(): ChatPageReport | undefined {
      return page?.report;
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    openPage(): ForegroundChatPage {
      const own: NonNullable<typeof page> = { report: undefined };
      const answer = (location: RouteLocation, data: ChatRouteData | null) => {
        own.report = { location, data };
        if (page === own) {
          publish();
        }
      };
      page = own;
      publish();
      return {
        resolved: answer,
        failed: (location) => answer(location, null),
        close() {
          if (page === own) {
            page = undefined;
            publish();
          }
        },
      };
    },
    dispose(): void {
      listeners.clear();
      for (const stop of stops) {
        stop();
      }
    },
  };
}
