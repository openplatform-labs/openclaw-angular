import type { RouteLocation } from "@openclaw/uirouter";
import type { SkillStatusReport } from "@ui/api/types.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { loadSkillStatusReport } from "@ui/lib/skills/status-report.ts";
import { skillsRouteLocation } from "@ui/pages/skills/route-location.ts";

/** "discovery" is the "skills" route, "settings" the "skill-settings" route. */
export type SkillsSurface = "discovery" | "settings";

export type SkillsRouteData = {
  gateway: ApplicationContext["gateway"];
  gatewaySnapshot: ApplicationGatewaySnapshot;
  agents: ApplicationContext["agents"];
  requestedAgentId: string | null;
  selectedAgentId: string | null;
  selectionIntentRevision: number;
  reportRead?: Promise<SkillStatusReport | undefined>;
  error: string | null;
};

/** The agent of the address. Opening a skill's page does not load the route again. */
export function skillsRouteAgent(location: RouteLocation): string | null {
  return new URLSearchParams(skillsRouteLocation(location).search).get("agent");
}

/** Route data with the inventory already being read. Abort `signal` when it is replaced. */
export async function loadSkillsRouteData(
  context: Pick<
    ApplicationContext,
    "agents" | "agentSelection" | "gateway" | "settingsAgentSelection"
  >,
  surface: SkillsSurface,
  location: RouteLocation,
  signal: AbortSignal,
): Promise<SkillsRouteData> {
  const requestedAgentId = skillsRouteAgent(location);
  const { gateway, agents } = context;
  const gatewaySnapshot = gateway.snapshot;
  const selection =
    surface === "settings" ? context.settingsAgentSelection : context.agentSelection;
  const { selectedId } = selection.state;
  const selectionIntentRevision = selection.intentRevision;
  const { client } = gatewaySnapshot;
  let error: string | null = null;
  let selectedAgentId: string | null = null;
  if (gatewaySnapshot.phase === "connected" && client) {
    try {
      const list = await agents.ensureList();
      const agentId = requestedAgentId ?? selectedId ?? list?.defaultId;
      selectedAgentId = list?.agents.some((agent) => agent.id === agentId)
        ? (agentId ?? null)
        : null;
    } catch (failure) {
      error = formatUiError(failure);
    }
  }
  const current = gateway.snapshot;
  const reportRead =
    client &&
    selectedAgentId &&
    !signal.aborted &&
    current.phase === "connected" &&
    current.client === client &&
    current.hello === gatewaySnapshot.hello &&
    hasOperatorReadAccess(current.hello?.auth ?? null) &&
    selection.intentRevision === selectionIntentRevision
      ? loadSkillStatusReport(client, selectedAgentId)
      : undefined;
  void reportRead?.catch(() => undefined);
  return {
    gateway,
    gatewaySnapshot,
    agents,
    requestedAgentId,
    selectedAgentId,
    selectionIntentRevision,
    ...(reportRead ? { reportRead } : {}),
    error,
  };
}
