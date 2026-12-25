import type { RouteLocation } from "@openclaw/uirouter";
import { INTERNAL_SESSION_PATH_PARAM, pathForRoute } from "@ui/app-route-paths.ts";
import { sessionRefFromPath } from "@ui/app-session-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import type { BoardFace } from "@ui/lib/board/settings.ts";
import {
  buildAgentMainSessionKey,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import { preloadSessionMessageSubscriptions } from "@ui/lib/sessions/session-scoped-operations.ts";
import { PendingSessionCreate } from "@ui/pages/chat/pending-session-create-lazy.ts";
import { sessionRouteHints } from "@ui/pages/chat/route-draft.ts";
import { loadChatRoute } from "@ui/pages/chat/route-loader.ts";
import type { ChatRouteData } from "@ui/pages/chat/session-route-data.ts";

export type SessionRoute = Extract<ChatRouteData, { kind: "session" }>;

export type ResolveChatRouteOptions = {
  readonly signal: AbortSignal;
  /** The session that the page shows for this address, when it is loaded again. */
  readonly revalidation?: SessionRoute;
};

/** The base route of a face can carry the address of the session as a parameter. */
function bridgedPath(basePath: string, location: RouteLocation, face: BoardFace): string | null {
  return location.pathname === pathForRoute(face, basePath)
    ? new URLSearchParams(location.search).get(INTERNAL_SESSION_PATH_PARAM)
    : null;
}

/**
 * What the answer depends on: account of the Gateway, session path and search. The hash is left
 * out, so a change of it alone loads nothing.
 */
export function chatRouteKey(
  context: Pick<ApplicationContext, "gateway" | "basePath">,
  location: RouteLocation,
  face: BoardFace,
): string {
  const bridged = bridgedPath(context.basePath, location, face);
  const search = new URLSearchParams(location.search);
  if (bridged) {
    search.delete(INTERNAL_SESSION_PATH_PARAM);
  }
  return [
    gatewayPresentationScope(context.gateway).key,
    bridged ?? location.pathname,
    search.toString(),
  ].join("\0");
}

/** A session that the Gateway does not know yet. Only this browser can resolve it. */
function resolvePendingCreation(
  context: ApplicationContext,
  location: RouteLocation,
  face: BoardFace,
): SessionRoute | undefined {
  if (!context.chatSubmissions.creating) {
    return undefined;
  }
  const mainKey = resolveUiConfiguredMainKey({
    agentsList: context.agents.state.agentsList,
    hello: context.gateway.snapshot.hello,
  });
  const pathname = bridgedPath(context.basePath, location, face) ?? location.pathname;
  const target = sessionRefFromPath(pathname, context.basePath, mainKey);
  if (!target || target.namespace !== face || target.kind === "short") {
    return undefined;
  }
  const sessionKey =
    target.kind === "main"
      ? buildAgentMainSessionKey({ agentId: target.agentId, mainKey })
      : target.sessionKey;
  const creation = context.chatSubmissions.creationFor(sessionKey);
  return creation && !creation.admitted
    ? {
        kind: "session",
        sessionKey: creation.sessionKey,
        agentId: target.agentId,
        ...sessionRouteHints(location),
        face,
        creation,
      }
    : undefined;
}

/**
 * Finds what an address of the chat page shows. Null when it is no address of this face. Rejects
 * when the Gateway cannot answer or `signal` aborts.
 *
 * Source: ui/src/pages/chat/route.ts and loadSessionPage. The latter is not used, because it reads
 * the shown session from the router, whose matches carry no data here.
 */
export async function resolveChatRoute(
  context: ApplicationContext,
  location: RouteLocation,
  face: BoardFace,
  { signal, revalidation }: ResolveChatRouteOptions,
): Promise<ChatRouteData | null> {
  // The transcript needs it next. A failure shows up there.
  preloadSessionMessageSubscriptions().catch(() => undefined);
  const pending = resolvePendingCreation(context, location, face);
  if (pending) {
    signal.throwIfAborted();
    await retryControlUiImport(() => PendingSessionCreate.preload(), signal);
    signal.throwIfAborted();
    return pending;
  }
  const route = await retryControlUiImport(
    () => loadChatRoute(context, location, face, signal, revalidation),
    signal,
  );
  if (!("kind" in route)) {
    return null;
  }
  if (route.kind !== "session") {
    return route;
  }
  const creation = context.chatSubmissions.creationFor(route.sessionKey);
  if (creation || context.placementStartup.get(route.sessionKey)?.initialTurn) {
    await retryControlUiImport(() => PendingSessionCreate.preload(), signal);
    signal.throwIfAborted();
  }
  if (creation) {
    // Not a copy: the loader completes this object later, when it learns the canonical address.
    route.creation = creation;
  }
  return route;
}
