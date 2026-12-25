import { formatDocumentTitle, pageTitleForRoute } from "@ui/app-navigation.ts";
import { isSessionRouteId } from "@ui/app-route-paths.ts";
import type { ShellRouteState } from "@ui/app/app-host-route-state.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { askBrandLabel } from "@ui/components/theme-brand-label.ts";
import { normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import {
  isUiGlobalSessionKey,
  normalizeAgentId,
  parseAgentSessionKey,
  resolveUiConfiguredMainKey,
  resolveUiKnownSelectedGlobalAgentId,
} from "@ui/lib/sessions/session-key.ts";
import { pluginPageLabel } from "./substitutes/plugin-route";

type TitleContext = Pick<
  ApplicationContext,
  | "agents"
  | "basePath"
  | "config"
  | "gateway"
  | "nativeDeviceSettings"
  | "overlays"
  | "plugins"
  | "sessions"
  | "theme"
>;

/** `(n) page - brand · environment`, where n counts the approvals that wait. */
export function shellDocumentTitle(
  context: TitleContext,
  { routeId, location }: ShellRouteState,
  activeSessionKey: string,
): string | null {
  if (!routeId) {
    return null;
  }
  const page =
    routeId === "custodian"
      ? askBrandLabel()
      : pageTitleForRoute(routeId, context.nativeDeviceSettings?.snapshot, () =>
          pluginPageLabel(context, location),
        );
  const session =
    isSessionRouteId(routeId) && activeSessionKey ? sessionTitle(context, activeSessionKey) : "";
  const title = formatDocumentTitle({
    context: session || page,
    brandName: context.theme.branding.brandName,
    attentionCount:
      context.gateway.snapshot.phase === "connected"
        ? context.overlays.snapshot.approvalQueue.length
        : 0,
  });
  const environment = context.config.current.environment;
  return environment ? `${title} · ${environment.label}` : title;
}

/** The main session of an agent carries the name of the agent. */
function sessionTitle({ gateway, agents, sessions }: TitleContext, sessionKey: string): string {
  const { hello, assistantAgentId } = gateway.snapshot;
  const { agentsList } = agents.state;
  const parsed = parseAgentSessionKey(sessionKey);
  const mainAgentId = isUiGlobalSessionKey(sessionKey)
    ? resolveUiKnownSelectedGlobalAgentId({ assistantAgentId, agentsList, hello })
    : parsed?.rest === resolveUiConfiguredMainKey({ agentsList, hello })
      ? normalizeAgentId(parsed.agentId)
      : undefined;
  const agent = mainAgentId
    ? agentsList?.agents.find(({ id }) => normalizeAgentId(id) === mainAgentId)
    : undefined;
  return agent
    ? normalizeAgentLabel(agent)
    : resolveSessionDisplayName(
        sessionKey,
        sessions.presentation.result?.sessions.find(({ key }) => key === sessionKey),
      );
}
