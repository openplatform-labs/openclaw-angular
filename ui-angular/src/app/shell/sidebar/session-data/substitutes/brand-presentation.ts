import { currentThemeBranding } from "@ui/app/theme-branding.ts";
import type { NativeGatewaysSnapshot } from "@ui/app/native-gateways.runtime.ts";
import type { AppSidebarSessionNavigationElement } from "@ui/components/app-sidebar-session-navigation.ts";
import { normalizeAgentLabel, resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";

/**
 * Substitute for ui/src/components/app-sidebar-render.tsx. The saved sidebar needs the name and
 * picture that the header shows, not the header.
 */

export type SidebarBrandHost = Pick<
  AppSidebarSessionNavigationElement,
  "sessionDataContext" | "sidebarAgentsMode" | "activeChipAgent"
> & { readonly nativeGatewaySnapshot: NativeGatewaysSnapshot | null };

/** The selected agent in chip mode, otherwise the Gateway or the product. */
export function readSidebarBrandPresentation(host: SidebarBrandHost) {
  const context = host.sessionDataContext;
  const { agent, identity } =
    host.sidebarAgentsMode === "chip"
      ? host.activeChipAgent()
      : { agent: undefined, identity: null };
  const branding = context.theme.branding ?? currentThemeBranding();
  const native = host.nativeGatewaySnapshot;
  const gateway = native?.gateways.find((candidate) => candidate.id === native.currentId);
  return {
    agentId: agent?.id,
    textAvatar: agent ? resolveAgentTextAvatar(agent, identity) : undefined,
    name: agent ? normalizeAgentLabel(agent, identity) : gateway?.name.trim() || branding.brandName,
    avatar: agent
      ? resolveAgentAvatarUrl(agent, identity)
      : (context.config.current.assistantIdentity.avatar ?? null),
    icon: branding.brandIcon,
    iconUrl: branding.artwork?.icons?.[branding.brandIcon]?.url,
    environment: context.config.current.environment?.label ?? null,
  };
}
