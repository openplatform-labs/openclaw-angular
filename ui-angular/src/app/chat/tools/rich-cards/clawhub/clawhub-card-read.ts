import type { ClawHubRecommendation } from "@openclaw-src/shared/clawhub-recommendations.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { loadPluginDiscoveryDetail, type PluginsInspectResult } from "@ui/lib/plugins/index.ts";
import type { ClawHubSkillDetail } from "@ui/lib/skills/index.ts";
import { loadSkillStatusReport } from "@ui/lib/skills/status-report.ts";
import type { CardStatus } from "@ui/pages/chat/components/chat-clawhub-card-status.ts";
import { installRequestForDiscoveryDetail } from "@ui/pages/plugins/plugins-page-model.ts";

type PluginCard = Extract<ClawHubRecommendation, { kind: "plugin" }>;
type SkillCard = Extract<ClawHubRecommendation, { kind: "skill" }>;

/** What is known about a plugin before anybody asks the gateway about it. */
export function previewStatus(
  card: ClawHubRecommendation,
  snapshot: ApplicationGatewaySnapshot,
): CardStatus {
  const admin = hasOperatorAdminAccess(snapshot.hello?.auth ?? null);
  return {
    ...card,
    preview: true,
    canInstall: !card.installed && admin,
    restricted: !admin,
    disabled: false,
  };
}

/** For somebody who may not read the plugins of this gateway. */
export function restrictedStatus(card: ClawHubRecommendation): CardStatus {
  return { ...card, installed: false, canInstall: false, restricted: true, disabled: false };
}

export async function readPluginStatus(
  card: PluginCard,
  client: GatewayBrowserClient,
  snapshot: ApplicationGatewaySnapshot,
  signal: AbortSignal,
): Promise<CardStatus> {
  const detail = await loadPluginDiscoveryDetail(client, card.id, signal);
  signal.throwIfAborted();
  const { catalog, local } = detail.plugin;
  const admin = hasOperatorAdminAccess(snapshot.hello?.auth ?? null);
  const inspection =
    local.installed &&
    local.pluginId &&
    canCallGatewayMethod(snapshot, "mcp.authLogin", "operator.admin")
      ? await client.request<PluginsInspectResult>(
          "plugins.inspect",
          { pluginId: local.pluginId },
          { signal },
        )
      : undefined;
  signal.throwIfAborted();
  const accounts = inspection?.mcpAuth;
  return {
    ...card,
    name: catalog.name,
    author: catalog.author,
    description: catalog.summary,
    iconUrl: catalog.imageUrl ?? detail.detail?.author?.imageUrl,
    pluginId: local.pluginId,
    official: catalog.official,
    inspection,
    installed: local.installed,
    canInstall: local.action === "install" && admin,
    install: (admin && catalog.official && installRequestForDiscoveryDetail(detail)) || undefined,
    restricted: !admin,
    disabled: local.installed && local.state === "disabled",
    connection: accounts?.length
      ? accounts.some((server) => server.state !== "authorized")
        ? "sign-in"
        : "connected"
      : undefined,
  };
}

export async function readSkillStatus(
  card: SkillCard,
  client: GatewayBrowserClient,
  agentId: string | undefined,
  signal: AbortSignal,
): Promise<CardStatus> {
  if (!agentId) {
    throw new Error("Skill recommendations require an agent.");
  }
  const [detail, report] = await Promise.all([
    client.request<ClawHubSkillDetail>("skills.detail", { slug: card.id }, { signal }),
    loadSkillStatusReport(client, agentId),
  ]);
  signal.throwIfAborted();
  const { skill } = detail;
  if (!skill || !report) {
    throw new Error("Skill details are unavailable.");
  }
  const installed = report.skills.some(
    ({ clawhub }) =>
      clawhub?.status === "linked" &&
      clawhub.valid &&
      !clawhub.requestedReference &&
      clawhub.registry === card.registry &&
      `@${clawhub.ownerHandle}/${clawhub.slug}` === card.id,
  );
  return {
    ...card,
    name: skill.displayName,
    author: detail.owner?.handle ?? undefined,
    pluginId: undefined,
    description: skill.summary ?? undefined,
    official:
      skill.isOfficial ??
      (card.official &&
        detail.registry === card.registry &&
        detail.installRef === card.skillRef),
    installed,
    canInstall: !installed,
    restricted: false,
    disabled: false,
  };
}
