import type { RouteLocation } from "@openclaw/uirouter";
import {
  agentRouteFromPath,
  INTERNAL_AGENT_PATH_PARAM,
  pathForAgentPanel,
  pathForRoute,
  restoreBridgedRouteLocation,
} from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { DEFAULT_AGENT_PANEL } from "@ui/lib/agents/panels.ts";

export type AgentsRouteData = ReturnType<typeof resolveAgentsRouteLocation> & {
  settingsAgentSelection: ApplicationContext["settingsAgentSelection"];
  selectionIntentRevision: number;
};

export function resolveAgentsRouteLocation(sourceLocation: RouteLocation, basePath = "") {
  const location = restoreBridgedRouteLocation(sourceLocation, INTERNAL_AGENT_PATH_PARAM);
  const pathRoute = agentRouteFromPath(location.pathname, basePath);
  const params = new URLSearchParams(location.search);
  const legacyAgentId = params.get("agent")?.trim() ?? "";
  const legacyAgent =
    legacyAgentId && !legacyAgentId.includes("/") && legacyAgentId !== "." && legacyAgentId !== ".."
      ? legacyAgentId
      : null;
  const requestedAgentId = pathRoute?.agentId ?? legacyAgent;
  let canonicalLocation: RouteLocation | undefined;
  if (params.has("agent") || pathRoute?.invalidPanel) {
    params.delete("agent");
    const search = params.toString();
    canonicalLocation = {
      pathname: requestedAgentId
        ? pathForAgentPanel(requestedAgentId, pathRoute?.panelSegment ?? null, basePath)
        : pathForRoute("agents", basePath),
      search: search ? `?${search}` : "",
      hash: location.hash,
    };
  }
  return {
    location,
    requestedAgentId,
    panel: pathRoute?.panel ?? DEFAULT_AGENT_PANEL,
    ...(canonicalLocation ? { canonicalLocation } : {}),
  };
}

/**
 * Route data for the agents page. A result that carries an older selection intent revision than
 * settingsAgentSelection was superseded by an explicit agent choice.
 */
export async function loadAgentsRouteData(
  context: Pick<ApplicationContext, "agents" | "basePath" | "settingsAgentSelection">,
  location: RouteLocation,
): Promise<AgentsRouteData> {
  const route = resolveAgentsRouteLocation(location, context.basePath);
  const settingsAgentSelection = context.settingsAgentSelection;
  const selectionIntentRevision = settingsAgentSelection.intentRevision;
  if (!context.agents.state.agentsList) {
    await context.agents.ensureList();
  }
  return { ...route, settingsAgentSelection, selectionIntentRevision };
}
